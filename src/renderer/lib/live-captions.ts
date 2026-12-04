// Turns a live audio stream into captions while recording, the way TV and meeting captions work:
//  - words show up while the person is still talking (a quick preview pass re-reads the current phrase),
//  - each phrase is finalised at a natural pause, and long phrases are cut in the quietest gap between
//    words rather than at a fixed length, so words are never chopped in half,
//  - the on-screen text rolls over two short lines and clears after a few seconds of silence,
//  - the finalised phrases become timed caption lines for the editor and SRT/VTT export.
import { capDurations, cleanText, lastLines } from '@shared/captions';
import { quietestPoint, rms, RATE } from '@shared/audio-cut';
import type { CaptionSegment } from '@shared/types';
import { transcriber } from './transcriber';

/** Seconds of quiet that end a phrase. */
const PAUSE = 0.5;
/** Shortest phrase worth finalising on its own (seconds). */
const MIN_PHRASE = 1.2;
/** A phrase is cut (at its quietest gap) once it gets this long, so captions keep flowing. */
const MAX_PHRASE = 10;
/** Longest phrase while transcription is falling behind (fewer, longer runs catch up faster). */
const MAX_PHRASE_BEHIND = 20;
/** How often the live preview refreshes while someone is talking (seconds). */
const PREVIEW_EVERY = 0.7;
/** Clear the caption after this much silence (seconds). */
const CLEAR_AFTER = 4;
/** Characters per on-screen caption line. */
const LINE = 52;

export class LiveCaptioner {
  segments: CaptionSegment[] = [];
  /** Phrases waiting to be transcribed. */
  backlog = 0;

  private ctx: AudioContext;
  private node: ScriptProcessorNode;
  private buf = new Float32Array(RATE * (MAX_PHRASE_BEHIND + 2));
  private len = 0;
  /** Recording time of buf[0], in seconds. */
  private bufStart = 0;
  private voiced = 0;
  private silent = 0;
  /** Adaptive background-noise level, so system audio and quiet mics both work. */
  private noiseFloor = 0.004;
  private sincePreview = 0;
  private previewBusy = false;
  /** Bumped whenever the phrase being previewed is finalised, so stale previews are ignored. */
  private phraseId = 0;
  private pendingWork: Promise<void> = Promise.resolve();

  /** Finalised text still on screen, with the time it was spoken. */
  private shown: { text: string; end: number }[] = [];
  private interim = '';
  private lastSpeech = 0;
  private lastShown = '';
  private clearTimer: number;

  constructor(
    stream: MediaStream,
    private elapsed: () => number,
    private recording: () => boolean,
    private language: string,
    private onText: (text: string) => void,
  ) {
    this.ctx = new AudioContext({ sampleRate: RATE });
    const src = this.ctx.createMediaStreamSource(stream);
    this.node = this.ctx.createScriptProcessor(2048, 1, 1);
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    src.connect(this.node);
    this.node.connect(mute);
    mute.connect(this.ctx.destination);
    this.node.onaudioprocess = (e) => this.onAudio(e.inputBuffer.getChannelData(0));
    this.clearTimer = window.setInterval(() => this.render(), 500);
  }

  private onAudio(data: Float32Array) {
    if (!this.recording()) {
      if (this.len) this.finalise(this.len);
      return;
    }
    const dur = data.length / RATE;
    if (!this.len) {
      this.bufStart = Math.max(0, this.elapsed() - dur);
      this.voiced = 0;
      this.silent = 0;
    }
    if (this.len + data.length > this.buf.length) this.finalise(this.len);
    this.buf.set(data, this.len);
    this.len += data.length;

    let sum = 0;
    for (const v of data) sum += v * v;
    const level = Math.sqrt(sum / data.length);
    const speaking = level > Math.max(0.006, this.noiseFloor * 3);
    // The floor follows quiet stretches quickly and loud ones very slowly.
    // (Capped, so a long stretch of non-stop talking can't raise it above the voice.)
    this.noiseFloor = Math.min(0.02, level < this.noiseFloor ? this.noiseFloor * 0.8 + level * 0.2 : this.noiseFloor * 0.9995 + level * 0.0005);
    if (speaking) {
      this.silent = 0;
      this.voiced += dur;
      this.lastSpeech = this.elapsed();
    } else this.silent += dur;

    // Nothing but silence so far: keep only the last half second as lead-in, so the buffer never fills with quiet.
    if (this.voiced === 0 && this.len > RATE) {
      const keep = RATE / 2;
      this.buf.copyWithin(0, this.len - keep, this.len);
      this.bufStart += (this.len - keep) / RATE;
      this.len = keep;
      return;
    }

    const total = this.len / RATE;
    const max = this.backlog >= 2 ? MAX_PHRASE_BEHIND : MAX_PHRASE;
    if (this.voiced > 0 && total >= MIN_PHRASE && this.silent >= PAUSE) {
      // Keep a little of the pause as a tail, then cut.
      this.finalise(this.len - Math.max(0, Math.floor((this.silent - 0.25) * RATE)));
    } else if (total >= max) {
      // Still talking: cut in the quietest gap of the last two seconds and carry the rest over.
      this.finalise(quietestPoint(this.buf.subarray(0, this.len), this.len - RATE * 2, this.len - RATE * 0.3));
    } else if (this.voiced > 0.3) {
      this.sincePreview += dur;
      if (this.sincePreview >= PREVIEW_EVERY) this.preview();
    }
  }

  /** Re-read the phrase so far and show it as provisional text. */
  private preview() {
    if (this.previewBusy || this.backlog > 0 || !transcriber.idle) return;
    this.sincePreview = 0;
    this.previewBusy = true;
    const id = this.phraseId;
    transcriber
      .preview(this.buf.subarray(0, this.len), this.language)
      .then((text) => {
        if (text !== null && id === this.phraseId) {
          this.interim = text;
          this.render();
        }
      })
      .catch(() => undefined)
      .finally(() => (this.previewBusy = false));
  }

  /** Send buf[0, cut) for final transcription and keep the rest as the start of the next phrase. */
  private finalise(cut: number) {
    cut = Math.max(0, Math.min(this.len, Math.round(cut)));
    const audio = this.buf.slice(0, cut);
    const start = this.bufStart;
    const hadVoice = this.voiced > 0.25;
    this.buf.copyWithin(0, cut, this.len);
    this.len -= cut;
    this.bufStart += cut / RATE;
    // Whatever carries over counts as speech only if it is louder than the background.
    this.voiced = this.len && rms(this.buf, 0, this.len) > Math.max(0.006, this.noiseFloor * 3) ? this.len / RATE : 0;
    this.silent = 0;
    this.sincePreview = 0;
    this.phraseId++;
    if (!hadVoice || !audio.length) {
      this.interim = '';
      return;
    }
    const provisional = this.interim;
    this.backlog++;
    this.pendingWork = this.pendingWork.then(() =>
      transcriber
        .transcribe(audio, start, this.language)
        .then((segs) => {
          this.segments.push(...segs);
          const text = segs.map((s) => s.text).join(' ');
          if (text) this.shown.push({ text, end: segs[segs.length - 1].end });
        })
        .catch((err) => console.warn('Live caption phrase failed:', err))
        .finally(() => {
          this.backlog--;
          // The preview belonged to this phrase; once the final text is in, drop it.
          if (this.interim === provisional) this.interim = '';
          this.render();
        }),
    );
  }

  /** Roll-up display: the last two lines of recent speech, cleared after a few quiet seconds. */
  private render() {
    const now = this.elapsed();
    let text = '';
    if (this.recording() && now - this.lastSpeech > CLEAR_AFTER && this.backlog === 0) {
      this.shown = [];
      this.interim = '';
    } else {
      this.shown = this.shown.filter((s) => now - s.end < 8).slice(-3);
      text = cleanText([...this.shown.map((s) => s.text), this.interim].join(' '));
    }
    const display = lastLines(text, LINE, 2);
    if (display !== this.lastShown) {
      this.lastShown = display;
      this.onText(display);
    }
  }

  /** Stop listening and wait for the last phrases to be transcribed. */
  async stop(): Promise<CaptionSegment[]> {
    if (this.len) this.finalise(this.len);
    window.clearInterval(this.clearTimer);
    this.node.onaudioprocess = null;
    this.node.disconnect();
    await this.ctx.close().catch(() => undefined);
    await this.pendingWork;
    return capDurations([...this.segments].sort((a, b) => a.start - b.start));
  }
}
