// Helpers for cutting 16 kHz speech audio at natural pauses instead of in the middle of a word.

export const RATE = 16000;

/** Root-mean-square level of `audio[from, to)`. */
export function rms(audio: Float32Array, from = 0, to = audio.length): number {
  const a = Math.max(0, from);
  const b = Math.min(audio.length, to);
  if (b <= a) return 0;
  let sum = 0;
  for (let i = a; i < b; i++) sum += audio[i] * audio[i];
  return Math.sqrt(sum / (b - a));
}

/**
 * Sample index of the quietest 100 ms stretch between `from` and `to` (its middle), which is almost
 * always a gap between words. Falls back to `to` when the range is empty.
 */
export function quietestPoint(audio: Float32Array, from: number, to: number, win = RATE / 10): number {
  const a = Math.max(0, Math.floor(from));
  const b = Math.min(audio.length, Math.floor(to));
  if (b - a <= win) return Math.max(a, Math.min(b, audio.length));
  const step = win / 4;
  let best = b;
  let bestLevel = Infinity;
  for (let i = a; i + win <= b; i += step) {
    const level = rms(audio, i, i + win);
    if (level < bestLevel) {
      bestLevel = level;
      best = i + win / 2;
    }
  }
  return Math.round(best);
}
