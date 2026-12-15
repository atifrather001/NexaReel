import { useCallback, useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { Circle, Headphones, Mic, Play, RefreshCw, Square, Volume2, X } from 'lucide-react';
import { useApp } from '../store/app';
import { recorder } from '../lib/recorder-engine';

/** Open the sound check from anywhere (Home header, Recorder, app menu). */
export function openSoundCheck(): void {
  window.dispatchEvent(new CustomEvent('open-sound-check'));
}

const OUTPUT_KEY = 'nexareel.soundcheck.output';
const TEST_SECONDS = 5;
const SEGMENTS = 28;

type SinkCapable = { setSinkId?: (id: string) => Promise<void> };

/** Route an <audio> element or AudioContext to an output device. Falls back silently to the system default. */
async function routeTo(target: SinkCapable, deviceId: string): Promise<void> {
  if (!target.setSinkId) return;
  try {
    await target.setSinkId(deviceId === 'default' ? '' : deviceId);
  } catch {
    /* device gone: keep the default output */
  }
}

/** Mount once in App. Listens for openSoundCheck() and shows the panel. */
export function SoundCheckHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onOpen = () => {
      if (recorder.active) {
        useApp.getState().toast('Finish the current recording before testing your speaker and microphone.', 'info');
        return;
      }
      setOpen(true);
    };
    window.addEventListener('open-sound-check', onOpen);
    return () => window.removeEventListener('open-sound-check', onOpen);
  }, []);
  return open ? <SoundCheck onClose={() => setOpen(false)} /> : null;
}

function SoundCheck({ onClose }: { onClose: () => void }) {
  const settings = useApp((s) => s.settings)!;
  const updateSettings = useApp((s) => s.updateSettings);
  const toast = useApp((s) => s.toast);

  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const [micAllowed, setMicAllowed] = useState<boolean | null>(null);
  const inputId = settings.recording.microphoneDeviceId || 'default';
  const [outputId, setOutputId] = useState<string>(() => localStorage.getItem(OUTPUT_KEY) || 'default');

  const loadDevices = useCallback(async () => {
    const all = await navigator.mediaDevices.enumerateDevices();
    setInputs(all.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications'));
    setOutputs(all.filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default' && d.deviceId !== 'communications'));
  }, []);

  useEffect(() => {
    void (async () => {
      const ok = await window.api.requestPermission('microphone');
      setMicAllowed(ok);
      await loadDevices();
    })();
    navigator.mediaDevices.addEventListener('devicechange', loadDevices);
    return () => navigator.mediaDevices.removeEventListener('devicechange', loadDevices);
  }, [loadDevices]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const chooseOutput = (id: string) => {
    setOutputId(id);
    localStorage.setItem(OUTPUT_KEY, id);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm" onMouseDown={onClose}>
      <div className="brand-frame relative w-[760px] max-w-[94vw] rounded-2xl p-px" onMouseDown={(e) => e.stopPropagation()}>
        <div className="home-bg max-h-[90vh] overflow-auto rounded-[15px]">
          <header className="flex items-start justify-between border-b border-white/5 px-7 pb-5 pt-6">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.07] bg-white/[0.03] px-3 py-1 text-[12px] text-ink-300">
                <Headphones size={13} className="text-cyan-300" />
                Sound check
              </span>
              <h2 className="mt-3 text-[26px] font-extrabold tracking-[-0.03em] text-white">
                Test your <span className="brand-text">speaker and microphone</span>
              </h2>
              <p className="mt-1 text-[13.5px] text-ink-400">Make sure you can be heard, and that you can hear, before you hit record.</p>
            </div>
            <button className="rounded-lg p-2 text-ink-400 transition-colors hover:bg-white/[0.06] hover:text-white" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </header>

          <div className="grid grid-cols-1 gap-4 p-7 md:grid-cols-2">
            <MicCard
              inputs={inputs}
              inputId={inputId}
              outputId={outputId}
              allowed={micAllowed}
              onChoose={(id) => void updateSettings({ recording: { microphoneDeviceId: id } })}
              onError={(m) => toast(m, 'error')}
            />
            <SpeakerCard outputs={outputs} outputId={outputId} onChoose={chooseOutput} />
          </div>

          <footer className="flex items-center justify-between border-t border-white/5 px-7 py-4 text-[12px] text-ink-500">
            <span>The microphone you pick here is also used for your recordings.</span>
            <button className="flex items-center gap-1.5 text-ink-400 hover:text-white" onClick={() => void loadDevices()}>
              <RefreshCw size={13} />
              Refresh devices
            </button>
          </footer>
        </div>
      </div>
    </div>
  );
}

function Card({ icon, title, hint, children }: { icon: React.ReactNode; title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.05] text-cyan-300">{icon}</span>
        <div>
          <div className="font-semibold text-white">{title}</div>
          <div className="text-[12px] text-ink-500">{hint}</div>
        </div>
      </div>
      {children}
    </section>
  );
}

function DeviceSelect({ value, devices, fallback, onChange }: { value: string; devices: MediaDeviceInfo[]; fallback: string; onChange: (id: string) => void }) {
  const known = value === 'default' || devices.some((d) => d.deviceId === value);
  return (
    <select
      value={known ? value : 'default'}
      onChange={(e) => onChange(e.target.value)}
      className="h-10 w-full rounded-xl border border-white/10 bg-[#0d1338] px-3 text-[13px] text-ink-200 outline-none transition-colors hover:border-white/20 focus:border-cyan-400/60"
    >
      <option value="default">System default</option>
      {devices.map((d, i) => (
        <option key={d.deviceId} value={d.deviceId}>
          {d.label || `${fallback} ${i + 1}`}
        </option>
      ))}
    </select>
  );
}

const BTN = 'flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold transition-all disabled:pointer-events-none disabled:opacity-40';
const GHOST = 'border border-white/10 bg-white/[0.04] text-ink-200 hover:border-white/20 hover:bg-white/[0.07]';

// ---------------------------------------------------------------------------------------------
// Microphone: live level meter + record a few seconds and play it back
// ---------------------------------------------------------------------------------------------

function MicCard({
  inputs,
  inputId,
  outputId,
  allowed,
  onChoose,
  onError,
}: {
  inputs: MediaDeviceInfo[];
  inputId: string;
  outputId: string;
  allowed: boolean | null;
  onChoose: (id: string) => void;
  onError: (msg: string) => void;
}) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [level, setLevel] = useState(0);
  const [peakDb, setPeakDb] = useState(-Infinity);
  const [heard, setHeard] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'recording' | 'ready' | 'playing'>('idle');
  const [progress, setProgress] = useState(0);
  const clipUrl = useRef<string | null>(null);
  const audioEl = useRef<HTMLAudioElement | null>(null);
  const mediaRec = useRef<MediaRecorder | null>(null);

  // Open the chosen microphone and drive the meter.
  useEffect(() => {
    if (!allowed) return;
    let s: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let raf = 0;
    let stopped = false;
    let smooth = 0;
    let lastDbUpdate = 0;
    setHeard(false);
    void (async () => {
      try {
        s = await navigator.mediaDevices.getUserMedia({
          audio: { deviceId: inputId !== 'default' ? { exact: inputId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        setStream(s);
        ctx = new AudioContext();
        const an = ctx.createAnalyser();
        an.fftSize = 1024;
        ctx.createMediaStreamSource(s).connect(an);
        const buf = new Float32Array(an.fftSize);
        const tick = (now: number) => {
          an.getFloatTimeDomainData(buf);
          let sum = 0;
          let peak = 0;
          for (const v of buf) {
            sum += v * v;
            peak = Math.max(peak, Math.abs(v));
          }
          const rms = Math.sqrt(sum / buf.length);
          const db = 20 * Math.log10(Math.max(rms, 1e-6));
          // Map -60 dB..0 dB onto 0..1, fast attack and slow release.
          const target = Math.min(1, Math.max(0, (db + 60) / 60));
          smooth = target > smooth ? target : smooth * 0.92 + target * 0.08;
          setLevel(smooth);
          if (db > -45) setHeard(true);
          if (now - lastDbUpdate > 250) {
            lastDbUpdate = now;
            setPeakDb(20 * Math.log10(Math.max(peak, 1e-6)));
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch (err) {
        onError(`Couldn't open that microphone: ${(err as Error).message}`);
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      s?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
      setStream(null);
      setLevel(0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputId, allowed]);

  // Clean up the test clip on close.
  useEffect(
    () => () => {
      mediaRec.current?.state === 'recording' && mediaRec.current.stop();
      audioEl.current?.pause();
      if (clipUrl.current) URL.revokeObjectURL(clipUrl.current);
    },
    [],
  );

  // Keep playback on the speaker chosen in the other card.
  useEffect(() => {
    if (audioEl.current) void routeTo(audioEl.current as SinkCapable, outputId);
  }, [outputId]);

  const record = () => {
    if (!stream) return;
    audioEl.current?.pause();
    const chunks: Blob[] = [];
    const mr = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : undefined });
    mediaRec.current = mr;
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = () => {
      if (clipUrl.current) URL.revokeObjectURL(clipUrl.current);
      clipUrl.current = URL.createObjectURL(new Blob(chunks, { type: mr.mimeType || 'audio/webm' }));
      setPhase('ready');
      setProgress(0);
      play();
    };
    mr.start();
    setPhase('recording');
    const t0 = performance.now();
    const step = () => {
      if (mr.state !== 'recording') return;
      const p = (performance.now() - t0) / (TEST_SECONDS * 1000);
      setProgress(Math.min(1, p));
      if (p >= 1) mr.stop();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const stopRecording = () => mediaRec.current?.state === 'recording' && mediaRec.current.stop();

  const play = () => {
    if (!clipUrl.current) return;
    const a = audioEl.current ?? new Audio();
    audioEl.current = a;
    a.src = clipUrl.current;
    a.ontimeupdate = () => a.duration && Number.isFinite(a.duration) && setProgress(a.currentTime / a.duration);
    a.onended = () => {
      setPhase('ready');
      setProgress(0);
    };
    void routeTo(a as SinkCapable, outputId).then(() =>
      a.play().then(
        () => setPhase('playing'),
        () => setPhase('ready'),
      ),
    );
  };

  const stopPlaying = () => {
    audioEl.current?.pause();
    setPhase('ready');
    setProgress(0);
  };

  const lit = Math.round(level * SEGMENTS);
  const status =
    allowed === false
      ? 'Microphone access is blocked'
      : !stream
        ? 'Starting microphone…'
        : heard
          ? 'We can hear you'
          : 'Say something to test';

  return (
    <Card icon={<Mic size={20} />} title="Microphone" hint="Speak and watch the meter move">
      <DeviceSelect value={inputId} devices={inputs} fallback="Microphone" onChange={onChoose} />

      {allowed === false ? (
        <div className="rounded-xl border border-amber-700/60 bg-amber-950/40 px-3.5 py-3 text-[12.5px] text-amber-200">
          NexaReel isn't allowed to use the microphone.{' '}
          <button className="font-semibold text-amber-100 underline" onClick={() => void window.api.openPermissionSettings('microphone')}>
            Open settings
          </button>
        </div>
      ) : (
        <div>
          <div className="flex h-9 items-end gap-[3px]" aria-label="Microphone level" role="meter" aria-valuenow={Math.round(level * 100)}>
            {Array.from({ length: SEGMENTS }, (_, i) => (
              <span
                key={i}
                className={clsx(
                  'flex-1 rounded-sm transition-colors duration-75',
                  i < lit ? (i >= SEGMENTS - 3 ? 'bg-[#ff2d4a]' : i >= SEGMENTS - 8 ? 'bg-amber-300' : 'bg-cyan-300') : 'bg-white/[0.07]',
                )}
                style={{ height: `${40 + (i / SEGMENTS) * 60}%`, boxShadow: i < lit && i < SEGMENTS - 8 ? '0 0 6px rgba(94,242,255,.45)' : undefined }}
              />
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between text-[12px]">
            <span className={clsx('flex items-center gap-1.5', heard ? 'text-cyan-300' : 'text-ink-400')}>
              <span className={clsx('h-1.5 w-1.5 rounded-full', heard ? 'bg-cyan-300 shadow-[0_0_8px_#5ef2ff]' : 'bg-ink-500')} />
              {status}
            </span>
            <span className="font-mono text-ink-500">{Number.isFinite(peakDb) ? `${Math.max(-60, peakDb).toFixed(0)} dB` : '–'}</span>
          </div>
        </div>
      )}

      <div className="mt-auto space-y-2">
        <div className="h-1 overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className={clsx('h-full rounded-full', phase === 'recording' ? 'bg-[#ff2d4a]' : 'bg-gradient-to-r from-cyan-300 to-violet-400')}
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <div className="flex gap-2">
          {phase === 'recording' ? (
            <button className={clsx(BTN, 'flex-1 bg-[#ff2d4a] text-white hover:brightness-110')} onClick={stopRecording}>
              <Square size={13} fill="currentColor" />
              Stop
            </button>
          ) : (
            <button className={clsx(BTN, GHOST, 'flex-1')} onClick={record} disabled={!stream || phase === 'playing'}>
              <Circle size={12} fill="#ff2d4a" className="text-[#ff2d4a]" />
              Record {TEST_SECONDS} seconds
            </button>
          )}
          {phase === 'playing' ? (
            <button className={clsx(BTN, GHOST)} onClick={stopPlaying}>
              <Square size={13} fill="currentColor" />
              Stop
            </button>
          ) : (
            <button className={clsx(BTN, GHOST)} onClick={play} disabled={phase !== 'ready'}>
              <Play size={14} fill="currentColor" />
              Play back
            </button>
          )}
        </div>
        <p className="text-[11.5px] text-ink-500">Your test clip plays through the speaker on the right and is never saved.</p>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Speaker: play a short chime on the left, the right, or both
// ---------------------------------------------------------------------------------------------

type Side = 'left' | 'both' | 'right';

function SpeakerCard({ outputs, outputId, onChoose }: { outputs: MediaDeviceInfo[]; outputId: string; onChoose: (id: string) => void }) {
  const [volume, setVolume] = useState(0.6);
  const [playing, setPlaying] = useState<Side | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const timer = useRef<number>(0);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      void ctxRef.current?.close();
    },
    [],
  );

  const getCtx = async () => {
    if (!ctxRef.current || ctxRef.current.state === 'closed') ctxRef.current = new AudioContext();
    const ctx = ctxRef.current;
    await routeTo(ctx as unknown as SinkCapable, outputId);
    if (ctx.state === 'suspended') await ctx.resume();
    return ctx;
  };

  // Re-route an open context when the output changes.
  useEffect(() => {
    if (ctxRef.current && ctxRef.current.state !== 'closed') void routeTo(ctxRef.current as unknown as SinkCapable, outputId);
  }, [outputId]);

  const playTone = async (side: Side) => {
    const ctx = await getCtx();
    const pan = side === 'left' ? -1 : side === 'right' ? 1 : 0;
    const out = ctx.createGain();
    out.gain.value = volume;
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    out.connect(panner).connect(ctx.destination);
    // A friendly three-note chime (C6, E6, G6), each with a soft attack and decay.
    const notes = [1046.5, 1318.5, 1568];
    const t0 = ctx.currentTime + 0.03;
    notes.forEach((f, i) => {
      const start = t0 + i * 0.22;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(0.5, start + 0.015);
      env.gain.exponentialRampToValueAtTime(0.001, start + 0.6);
      osc.connect(env).connect(out);
      osc.start(start);
      osc.stop(start + 0.65);
    });
    setPlaying(side);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPlaying(null), 1150);
  };

  return (
    <Card icon={<Volume2 size={20} />} title="Speaker" hint="Play a chime on each side">
      <DeviceSelect value={outputId} devices={outputs} fallback="Speaker" onChange={onChoose} />

      <div className="flex items-center justify-between gap-3 px-1 py-1">
        <SpeakerGlyph label="L" active={playing === 'left' || playing === 'both'} />
        <div className="flex flex-1 items-center gap-2">
          <Volume2 size={14} className="shrink-0 text-ink-500" />
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => setVolume(parseFloat(e.target.value))}
            className="w-full accent-cyan-300"
            aria-label="Test volume"
          />
        </div>
        <SpeakerGlyph label="R" active={playing === 'right' || playing === 'both'} />
      </div>

      <div className="mt-auto space-y-2">
        <div className="grid grid-cols-3 gap-2">
          <button className={clsx(BTN, GHOST)} onClick={() => void playTone('left')}>
            Left
          </button>
          <button className={clsx(BTN, 'brand-btn text-white')} onClick={() => void playTone('both')}>
            <Play size={14} fill="currentColor" />
            Both
          </button>
          <button className={clsx(BTN, GHOST)} onClick={() => void playTone('right')}>
            Right
          </button>
        </div>
        <p className="text-[11.5px] text-ink-500">If the left and right chimes come from the wrong side, your speakers or headphones are swapped.</p>
      </div>
    </Card>
  );
}

function SpeakerGlyph({ label, active }: { label: string; active: boolean }) {
  return (
    <span className="relative flex h-14 w-14 shrink-0 items-center justify-center">
      {active && <span className="absolute inset-0 animate-ping rounded-full bg-cyan-300/25" />}
      <span
        className={clsx(
          'relative flex h-12 w-12 items-center justify-center rounded-full border text-[13px] font-bold transition-all',
          active ? 'border-cyan-300/70 bg-cyan-300/15 text-white shadow-[0_0_22px_rgba(94,242,255,.45)]' : 'border-white/10 bg-white/[0.04] text-ink-400',
        )}
      >
        {label}
      </span>
    </span>
  );
}
