import { COLOR, FONT, H, W, type Kind } from './config';
import { RINGS, type Rock } from './physics';
import { seedRng } from './rng';

type Ctx = CanvasRenderingContext2D;

export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

function ball(c: Ctx, x: number, y: number, r: number, light: string, mid: string, dark: string): void {
  const g = c.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
  g.addColorStop(0, light); g.addColorStop(0.55, mid); g.addColorStop(1, dark);
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
}

function ringArc(c: Ctx, x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number): void {
  c.beginPath(); c.ellipse(x, y, rx, ry, rot, a0, a1); c.stroke();
}

export function drawBody(c: Ctx, k: Kind, x: number, y: number, r: number, t: number): void {
  if (k === 'planet') {
    c.lineWidth = r * 0.13; c.strokeStyle = 'rgba(255,214,232,.75)';
    ringArc(c, x, y, r * 1.65, r * 0.42, -0.35, Math.PI, Math.PI * 2);
    ball(c, x, y, r, '#ffe0ec', '#ff8fb8', '#a83f73');
    c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip();
    c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect(x - r, y - r * 0.25, r * 2, r * 0.22); c.restore();
    c.strokeStyle = 'rgba(255,214,232,.85)';
    ringArc(c, x, y, r * 1.65, r * 0.42, -0.35, 0, Math.PI);
  } else if (k === 'sun') {
    const g = c.createRadialGradient(x, y, r * 0.6, x, y, r * 2.5);
    g.addColorStop(0, 'rgba(255,212,71,.5)'); g.addColorStop(1, 'rgba(255,160,60,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 2.5, 0, 7); c.fill();
    ball(c, x, y, r, '#fffbe3', '#ffd447', '#ff8d3a');
  } else if (k === 'hole') {
    const g = c.createRadialGradient(x, y, r, x, y, r * 3);
    g.addColorStop(0, 'rgba(200,107,255,.35)'); g.addColorStop(1, 'rgba(200,107,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 3, 0, 7); c.fill();
    const rg = c.createLinearGradient(x - r * 2.4, y, x + r * 2.4, y);
    rg.addColorStop(0, '#c86bff'); rg.addColorStop(0.5, '#ffd0a8'); rg.addColorStop(1, '#ff8a5c');
    c.strokeStyle = rg; c.lineWidth = r * 0.42;
    ringArc(c, x, y, r * 2.2, r * 0.7, -0.3, Math.PI, Math.PI * 2);
    c.fillStyle = '#000'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    c.lineWidth = r * 0.14; c.strokeStyle = '#ffcfae'; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();
    c.strokeStyle = rg; c.lineWidth = r * 0.42;
    ringArc(c, x, y, r * 2.2, r * 0.7, -0.3, 0, Math.PI);
  } else if (k === 'rep') {
    ball(c, x, y, r, '#e8fcff', '#5fe3ff', '#1a7fa8');
    c.fillStyle = 'rgba(95,227,255,.85)';
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + (reduceMotion ? 0 : t * 0.6);
      const cx = x + Math.cos(a) * r * 1.55, cy = y + Math.sin(a) * r * 1.55, s = r * 0.32;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * s, cy + Math.sin(a) * s);
      c.lineTo(cx + Math.cos(a + 2.4) * s, cy + Math.sin(a + 2.4) * s);
      c.lineTo(cx + Math.cos(a - 2.4) * s, cy + Math.sin(a - 2.4) * s);
      c.fill();
    }
  } else if (k === 'fixed') {
    ball(c, x, y, r, '#e6eaff', '#8ea2ff', '#3c4796');
    c.fillStyle = 'rgba(40,48,120,.35)';
    for (const [a, b, q] of [[0.3, -0.2, 0.22], [-0.35, 0.3, 0.16], [0.1, 0.45, 0.12]]) {
      c.beginPath(); c.arc(x + a * r, y + b * r, q * r, 0, 7); c.fill();
    }
  } else {
    if (!reduceMotion) {
      const p = (t * 0.6) % 1;
      c.strokeStyle = `rgba(125,255,168,${0.45 * (1 - p)})`; c.lineWidth = 3;
      c.beginPath(); c.arc(x, y, r * (1.2 + p * 1.6), 0, 7); c.stroke();
    }
    const g = c.createRadialGradient(x, y, r * 0.8, x, y, r * 2);
    g.addColorStop(0, 'rgba(125,255,168,.3)'); g.addColorStop(1, 'rgba(125,255,168,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 2, 0, 7); c.fill();
    [-0.9, -0.45, 0.05].forEach((a, i) => {
      const ang = -Math.PI / 2 + a;
      c.fillStyle = i === 1 ? '#fff2a8' : '#e8fff0';
      c.beginPath(); c.arc(x + Math.cos(ang) * r * 0.95, y + Math.sin(ang) * r * 0.95, r * (i === 1 ? 0.22 : 0.17), 0, 7); c.fill();
    });
    ball(c, x, y, r, '#eafff1', '#7dffa8', '#239058');
    c.fillStyle = 'rgba(20,110,60,.35)';
    c.beginPath(); c.ellipse(x + r * 0.2, y + r * 0.25, r * 0.45, r * 0.22, 0.4, 0, 7); c.fill();
  }
}

export function drawRock(c: Ctx, o: Rock): void {
  const rng = seedRng('r' + o.s);
  c.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2, q = o.r * (0.72 + rng() * 0.32);
    if (i) c.lineTo(o.x + Math.cos(a) * q, o.y + Math.sin(a) * q);
    else c.moveTo(o.x + Math.cos(a) * q, o.y + Math.sin(a) * q);
  }
  c.closePath();
  const g = c.createLinearGradient(o.x - o.r, o.y - o.r, o.x + o.r, o.y + o.r);
  g.addColorStop(0, '#c9c3e6'); g.addColorStop(1, '#5d577f');
  c.fillStyle = g; c.fill();
  c.fillStyle = 'rgba(50,44,80,.4)';
  c.beginPath(); c.arc(o.x + o.r * 0.2, o.y - o.r * 0.1, o.r * 0.24, 0, 7); c.fill();
}

export function drawShip(c: Ctx, x: number, y: number, sz: number, t: number, tilt = 0): void {
  c.save(); c.translate(x, y); c.rotate(tilt);
  c.fillStyle = 'rgba(190,255,225,.28)';
  c.beginPath(); c.arc(0, -sz * 0.25, sz * 0.62, Math.PI, 0); c.fill();
  c.fillStyle = '#7dffa8';
  c.beginPath(); c.arc(0, -sz * 0.32, sz * 0.34, 0, 7); c.fill();
  c.fillStyle = '#10301c';
  c.beginPath();
  c.ellipse(-sz * 0.13, -sz * 0.36, sz * 0.08, sz * 0.11, 0, 0, 7);
  c.ellipse(sz * 0.13, -sz * 0.36, sz * 0.08, sz * 0.11, 0, 0, 7);
  c.fill();
  const g = c.createLinearGradient(0, -sz * 0.2, 0, sz * 0.35);
  g.addColorStop(0, '#f1eeff'); g.addColorStop(1, '#7a72ad');
  c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, sz * 1.15, sz * 0.36, 0, 0, 7); c.fill();
  ['#ff8fb8', '#ffd447', '#5fe3ff'].forEach((col, i) => {
    c.fillStyle = reduceMotion || ((t * 3 + i) | 0) % 3 === i ? col : 'rgba(255,255,255,.5)';
    c.beginPath(); c.arc((i - 1) * sz * 0.55, sz * 0.08, sz * 0.1, 0, 7); c.fill();
  });
  c.restore();
}

export function drawRings(c: Ctx, k: Kind, x: number, y: number, hot: boolean): void {
  c.save(); c.setLineDash([8, 12]); c.lineWidth = 2; c.strokeStyle = COLOR[k];
  RINGS[k].forEach((r, i) => {
    c.globalAlpha = (hot ? 0.5 : 0.2) * (1 - i * 0.25);
    c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();
  });
  c.restore();
}

/** Text label in world space; scale is screen pixels per world unit. */
export function drawLabel(c: Ctx, text: string, x: number, y: number, scale: number): void {
  c.font = `500 ${Math.max(12 / scale, 18)}px ${FONT}`;
  c.textAlign = 'center';
  c.fillStyle = 'rgba(236,236,239,.5)';
  c.fillText(text, x, y);
}

export function drawCross(c: Ctx, x: number, y: number, size: number, color: string): void {
  c.strokeStyle = color; c.lineWidth = 4;
  c.beginPath();
  c.moveTo(x - size, y - size); c.lineTo(x + size, y + size);
  c.moveTo(x + size, y - size); c.lineTo(x - size, y + size);
  c.stroke();
}

/** Small icon canvases for the tray and the help screen. */
export function iconCanvas(k: Kind | 'rock' | 'neb'): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = el.height = 88;
  const x = el.getContext('2d')!;
  if (k === 'rock') drawRock(x, { x: 44, y: 44, r: 26, s: 7 });
  else if (k === 'neb') {
    const g = x.createRadialGradient(44, 44, 4, 44, 44, 40);
    g.addColorStop(0, 'rgba(178,140,255,.75)'); g.addColorStop(1, 'rgba(255,143,184,0)');
    x.fillStyle = g; x.fillRect(0, 0, 88, 88);
  } else drawBody(x, k, 44, 44, k === 'hole' ? 15 : k === 'sun' ? 20 : k === 'planet' ? 19 : 24, 0);
  return el;
}

/** The starfield inside the play area, drawn once. */
export function makeStarfield(): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = W; el.height = H;
  const x = el.getContext('2d')!;
  x.fillStyle = '#0b0b0c'; x.fillRect(0, 0, W, H);
  const rng = seedRng('stars');
  for (let i = 0; i < 520; i++) {
    const q = rng();
    x.globalAlpha = 0.2 + rng() * 0.7;
    x.fillStyle = q < 0.05 ? '#ffd2e2' : q < 0.1 ? '#cdefff' : '#fff';
    x.beginPath();
    x.arc(rng() * W, rng() * H, rng() < 0.9 ? 0.8 + rng() * 1.2 : 2 + rng() * 1.2, 0, 7);
    x.fill();
  }
  return el;
}
