// Main-thread client for the speech-to-text worker.
import { normaliseSegments, capDurations, cleanText } from '@shared/captions';
import { quietestPoint, RATE } from '@shared/audio-cut';
import type { CaptionSegment } from '@shared/types';

type Progress = (fraction: number, label: string) => void;
interface Pending {
  resolve: (s: { start: number; end: number; text: string }[]) => void;
  reject: (e: Error) => void;
}

class Transcriber {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private model = '';
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private queue: Promise<unknown> = Promise.resolve();
  private files = new Map<string, { loaded: number; total: number }>();
  private onProgress: Progress | null = null;
  /** 'webgpu' or 'wasm' once a model has loaded. */
  device = '';

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const w = new Worker(new URL('./transcriber.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress' && m.file) {
        this.files.set(m.file, { loaded: m.loaded ?? 0, total: m.total ?? 0 });
        let l = 0;
        let t = 0;
        for (const f of this.files.values()) {
          l += f.loaded;
          t += f.total;
        }
        this.onProgress?.(t ? l / t : 0, `Downloading speech model… ${Math.round(l / 1e6)} / ${Math.round(t / 1e6)} MB`);
      } else if (m.type === 'result') {
        this.pending.get(m.id)?.resolve(m.segments);
        this.pending.delete(m.id);
      } else if (m.type === 'error') {
        if (m.id !== undefined && this.pending.has(m.id)) {
          this.pending.get(m.id)!.reject(new Error(m.message));
          this.pending.delete(m.id);
        } else this.loadError?.(new Error(m.message));
      } else if (m.type === 'ready') {
        if (m.device !== 'cached') this.device = m.device;
        this.loadDone?.();
      }
    };
    this.worker = w;
    return w;
  }

  private loadDone: (() => void) | null = null;
  private loadError: ((e: Error) => void) | null = null;

  /** Load (and on first use download) the speech model. */
  load(model: string, onProgress?: Progress): Promise<void> {
    if (this.ready && this.model === model) return this.ready;
    this.model = model;
    this.onProgress = onProgress ?? null;
    this.files.clear();
    const w = this.ensureWorker();
    this.ready = new Promise<void>((resolve, reject) => {
      this.loadDone = resolve;
      this.loadError = (e) => {
        this.ready = null;
        reject(e);
      };
    });
    const ortBase = new URL('./ort/', document.baseURI).href;
    w.postMessage({ type: 'load', model, ortBase });
    return this.ready;
  }

  /** Requests queued or running in the worker. */
  private inFlight = 0;

  /** True when the worker has nothing queued, so a quick live preview won't delay real work. */
  get idle(): boolean {
    return this.inFlight === 0;
  }

  private run(audio: Float32Array, language: string, timestamps: boolean): Promise<{ start: number; end: number; text: string }[]> {
    this.inFlight++;
    const go = async () => {
      await this.ready;
      const id = this.nextId++;
      return new Promise<{ start: number; end: number; text: string }[]>((resolve, reject) => {
        this.pending.set(id, { resolve, reject });
        this.ensureWorker().postMessage({ type: 'transcribe', id, audio, language, timestamps }, [audio.buffer]);
      });
    };
    const p = this.queue.then(go, go).finally(() => this.inFlight--);
    this.queue = p.catch(() => undefined);
    return p;
  }

  /** Transcribe 16 kHz mono audio. Times in the result are offset by `offset` seconds. */
  async transcribe(audio: Float32Array, offset: number, language: string): Promise<CaptionSegment[]> {
    const raw = await this.run(audio, language, true);
    return normaliseSegments(raw.map((r) => ({ ...r, start: r.start + offset, end: r.end + offset })));
  }

  /**
   * Quick text-only pass for the live caption preview. Returns null without running when the worker
   * is busy, so previews never queue up behind (or in front of) the real transcription.
   */
  async preview(audio: Float32Array, language: string): Promise<string | null> {
    if (!this.idle) return null;
    const raw = await this.run(audio.slice(), language, false);
    return cleanText(raw.map((r) => r.text).join(' '));
  }

  /** Transcribe a long recording in windows so progress can be reported. */
  async transcribeLong(audio: Float32Array, language: string, onProgress?: (f: number) => void): Promise<CaptionSegment[]> {
    const win = RATE * 60;
    const out: CaptionSegment[] = [];
    let i = 0;
    while (i < audio.length) {
      // Cut each window in a pause near the 60s mark, so no word is split between two windows.
      let end = Math.min(audio.length, i + win);
      if (end < audio.length) end = quietestPoint(audio, end - RATE * 5, Math.min(audio.length, end + RATE * 3));
      const slice = audio.slice(i, end);
      out.push(...(await this.transcribe(slice, i / RATE, language)));
      onProgress?.(Math.min(1, end / audio.length));
      i = end;
    }
    return capDurations(out);
  }
}

export const transcriber = new Transcriber();
