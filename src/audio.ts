/**
 * Soft, synthesized sound effects. Everything is a low, short "tap": a sine
 * whose pitch drops quickly, plus a whisper of filtered noise for texture.
 * All output goes through a gentle low-pass so nothing sounds sharp.
 * Nothing plays until the player interacts with the page.
 */
let ac: AudioContext | null = null;
let out: GainNode | null = null;
let on = true;

export function setSoundOn(value: boolean): void {
  on = value;
  if (out) out.gain.value = value ? 1 : 0;
}
export const soundOn = () => on;

/** Call from a user gesture: browsers only allow audio after one. */
export function unlockAudio(): void {
  try {
    if (!ac) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ac = new Ctx();
      out = ac.createGain();
      out.gain.value = on ? 1 : 0;
      const soften = ac.createBiquadFilter();
      soften.type = 'lowpass';
      soften.frequency.value = 2400;
      soften.Q.value = 0.5;
      out.connect(soften);
      soften.connect(ac.destination);
    }
    if (ac.state === 'suspended') void ac.resume();
  } catch { /* audio unavailable */ }
}

const ready = () => (ac && out && on ? ac : null);

/** A sine "body" with a quick pitch drop and a soft attack (no click). */
function body(freq: number, vol: number, decay: number, drop = 0.55, delay = 0): void {
  const a = ready(); if (!a) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * drop), t + decay);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  o.connect(g); g.connect(out!);
  o.start(t); o.stop(t + decay + 0.02);
}

/** Short low-passed noise, for the "contact" texture of a tap or a soft whoosh. */
function hush(dur: number, vol: number, from: number, to = from, attack = 0.003, delay = 0): void {
  const a = ready(); if (!a) return;
  const t = a.currentTime + delay;
  const buf = a.createBuffer(1, Math.max(1, (a.sampleRate * dur) | 0), a.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = buf;
  f.type = 'lowpass';
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(out!);
  src.start(t); src.stop(t + dur + 0.02);
}

/** A tiny tap: low thump plus a soft contact click. */
function tap(freq: number, vol = 0.22, decay = 0.08, delay = 0): void {
  body(freq, vol, decay, 0.55, delay);
  hush(0.025, vol * 0.25, 1400, 600, 0.002, delay);
}

export const sfx = {
  /** Picking an object up. */
  pick: () => tap(210, 0.18, 0.06),
  /** Setting an object down: a little deeper and rounder. */
  place: () => tap(150, 0.26, 0.1),
  /** An object going back to the tray, or a drop that didn't fit. */
  back: () => tap(120, 0.16, 0.07),
  /** Passing into a gravity ring: deeper rings sound a touch higher. */
  ring: (level: number) => tap([0, 180, 220, 270][level] ?? 220, 0.2, 0.12),
  /** Sound on/off confirmation. */
  toggle: () => tap(190, 0.18, 0.07),
  /** A soft, airy push. */
  launch: () => { hush(0.7, 0.09, 220, 900, 0.18); body(70, 0.16, 0.35, 0.8); },
  /** Three warm, low taps rising: a gentle "made it". */
  land: () => [196, 247, 294].forEach((f, i) => { body(f, 0.16, 0.45, 0.97, i * 0.11); hush(0.03, 0.04, 1200, 500, 0.002, i * 0.11); }),
  /** A muffled thud. */
  crash: () => { body(110, 0.3, 0.28, 0.35); hush(0.22, 0.1, 700, 200, 0.004); },
  /** A slow, low sink. */
  swallowed: () => { body(90, 0.24, 0.7, 0.3); hush(0.5, 0.05, 300, 80, 0.05); },
  /** Fading away. */
  drift: () => body(160, 0.09, 0.7, 0.5),
};

export function vibrate(pattern: number | number[]): void {
  try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
}
