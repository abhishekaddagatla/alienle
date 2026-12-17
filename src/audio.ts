/** Small synthesized sound effects. Nothing plays until the player interacts. */
let ac: AudioContext | null = null;
let master: GainNode | null = null;
let on = true;

export function setSoundOn(value: boolean): void {
  on = value;
  if (master) master.gain.value = value ? 1 : 0;
}
export const soundOn = () => on;

/** Call from a user gesture: browsers only allow audio after one. */
export function unlockAudio(): void {
  try {
    if (!ac) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ac = new Ctx();
      master = ac.createGain();
      master.gain.value = on ? 1 : 0;
      master.connect(ac.destination);
    }
    if (ac.state === 'suspended') void ac.resume();
  } catch { /* audio unavailable */ }
}

export function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, slideTo = 0, delay = 0): void {
  if (!ac || !master || !on) return;
  try {
    const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  } catch { /* ignore */ }
}

export function noise(dur: number, vol = 0.2, cutoff = 900): void {
  if (!ac || !master || !on) return;
  try {
    const b = ac.createBuffer(1, (ac.sampleRate * dur) | 0, ac.sampleRate), c = b.getChannelData(0);
    for (let i = 0; i < c.length; i++) c[i] = (Math.random() * 2 - 1) * (1 - i / c.length);
    const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    n.buffer = b; f.type = 'lowpass'; f.frequency.value = cutoff; g.gain.value = vol;
    n.connect(f); f.connect(g); g.connect(master);
    n.start();
  } catch { /* ignore */ }
}

export function vibrate(pattern: number | number[]): void {
  try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
}
