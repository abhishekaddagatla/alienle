import {
  CAUSE, COLOR, EMOJI, FONT, H, K, LEG_POINTS, LY, PREV, PROBE_COST, RING_NAME, SITE_URL, W, type Kind,
} from './config';
import { generateDay, generateLevel, practiceLevel, tutorialParts, validPos } from './levels';
import { legScore, simulate, type Level, type Point, type Placed, type SimResult } from './physics';
import {
  drawBody, drawCross, drawLabel, drawRings, drawRock, drawShip, iconCanvas, makeStarfield, reduceMotion,
} from './render';
import { setSoundOn, sfx, soundOn, unlockAudio, vibrate } from './audio';
import {
  dayNumber, pad, previousDay, store, todayStr, type DayState, type EndlessSave, type LegResult, type LegState,
} from './storage';
import { seedRng } from './rng';

/* ---------- DOM ---------- */
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('cv');
const ctx = cv.getContext('2d')!;
const stars = makeStarfield();

/* ---------- state ---------- */
/** A flight being animated: the real launch, or a probe that only shows where the path ends. */
interface Flight { r: SimResult; idx: number; fast: boolean; ei: number; zp: number; zs: number; probe: boolean }
const PROBE_COLOR = '#5fe3ff';
interface Drag {
  i: number; from: 'tray' | 'chip' | 'board'; orig: Placed | null; sx: number; sy: number;
  on: boolean; x: number; y: number; dx: number; dy: number; ok: boolean; inside: boolean; touch: boolean; id: number;
  /** Finger/cursor position in world units, and the current (eased) offset of the object from it. */
  fx: number; fy: number; ox: number; oy: number;
  /** True once the finger has actually moved (a plain tap never lifts the object). */
  moved: boolean;
}

/** How far above the finger (in screen pixels) a dragged object floats on touch screens. */
const TOUCH_LIFT = 72;
let previewKey = '';
interface Particle { x: number; y: number; vx: number; vy: number; l: number; r: number; c: string }
interface Popup { j: number; x: number; y: number; txt: string; c: string; l: number }

let date = '';
let levels: Level[] | null = null;
let day: DayState = { date: '', legs: [] };
let cur = 0;
let placed: Placed[] = [];
let preview: SimResult | null = null;
let fly: Flight | null = null;
let showSolution = false;
/** Whether the player has tucked the results card away to see the map. */
let cardTucked = false;
let solutionRun: SimResult | null = null;
/** The latest probe's path on the leg on screen, cached by leg. */
let probeRun: { key: string; r: SimResult } | null = null;
let drag: Drag | null = null;
let particles: Particle[] = [];
let pulses: { x: number; y: number; l: number }[] = [];
let popups: Popup[] = [];
let flights: Record<number, SimResult> = {};
let stats = store.stats();
type Mode = 'daily' | 'practice' | 'tutorial' | 'endless';
type Pickable = 'daily' | 'practice' | 'endless';
let mode: Mode = 'daily';
const practice = {
  level: practiceLevel(),
  leg: { placed: [], done: false, res: null } as LegState,
  tries: 0,
  best: 0,
};
/** The level and leg currently on screen (a daily leg or the practice level). */

/* The first-visit tutorial: three short flights with a coach bubble on the map. */
type TutStep = 'place1' | 'launch1' | 'land1' | 'place2' | 'launch2' | 'land2' | 'place3' | 'launch3' | 'done';
const TUT = tutorialParts();
const tut = {
  part: 0,
  step: 'place1' as TutStep,
  leg: { placed: [], done: false, res: null } as LegState,
  /** Why the last tutorial flight failed, if it did. */
  miss: '',
};
/** How close (world units) a drop must be to a tutorial target to snap onto it. */
const SNAP = 70;

/* Secret mode: endless generated levels behind a password, one launch each. */
let endless: EndlessSave | null = store.endless();
/** The next secret-mode level, built in the background while the current one is played. */
let endlessNext: { n: number; p: Promise<Level> } | null = null;
let endlessBusy = false;
/**
 * The password ("rocky", any letter case) is kept only as a hash, so it is not
 * sitting in the page as plain text. This keeps casual players out; it is not security.
 */
const SECRET_HASH = 0x45f6c0b7;
function hashText(t: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

const lvNow = (): Level => (mode === 'practice' ? practice.level : mode === 'tutorial' ? TUT[tut.part].lv : mode === 'endless' ? endless!.lv : levels![cur]);
const legNow = (): LegState => (mode === 'practice' ? practice.leg : mode === 'tutorial' ? tut.leg : mode === 'endless' ? endless!.leg : day.legs[cur]);
const flightKey = () => (mode === 'practice' ? -1 : mode === 'tutorial' ? -2 : mode === 'endless' ? -3 : cur);

/** The latest probe flight on the leg on screen, if one was sent and the leg is not flown yet. */
function probePath(): SimResult | null {
  const leg = legNow();
  if (leg.done || !leg.probeAt) return null;
  const key = `${mode}:${cur}`;
  if (probeRun?.key !== key) probeRun = { key, r: simulate(lvNow(), leg.probeAt, true) };
  return probeRun.r;
}
let scale = 0.5, dpr = 1;

const fmt = (n: number) => n.toLocaleString('en-US');
const dayTotal = () => day.legs.reduce((a, g) => a + (g.done && g.res ? g.res.sc : 0), 0);
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function saveDay(): void {
  if (mode === 'practice') { practice.leg.placed = placed; return; }
  if (mode === 'tutorial') { tut.leg.placed = placed; return; }
  if (mode === 'endless') { endless!.leg.placed = placed; store.saveEndless(endless!); return; }
  day.legs[cur].placed = placed;
  store.saveDay(day);
}

/* ---------- drawing ---------- */
function strokePath(P: Float32Array, n: number, color: string, width: number, dash?: number[]): void {
  const c = ctx;
  c.save();
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round';
  if (dash) c.setLineDash(dash);
  c.beginPath(); c.moveTo(P[0], P[1]);
  for (let i = 1; i < n; i++) c.lineTo(P[i * 2], P[i * 2 + 1]);
  c.stroke(); c.restore();
}

function draw(t: number): void {
  const c = ctx;
  c.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  c.save();
  c.beginPath(); c.roundRect(0, 0, W, H, 12 / scale); c.clip();
  c.drawImage(stars, 0, 0);
  c.restore();
  c.strokeStyle = 'rgba(255,255,255,.1)'; c.lineWidth = 1 / scale;
  c.beginPath(); c.roundRect(0.5 / scale, 0.5 / scale, W - 1 / scale, H - 1 / scale, 12 / scale); c.stroke();
  if (!levels) return;

  const lv = lvNow(), leg = legNow();
  if (lv.neb) {
    const n = lv.neb, g = c.createRadialGradient(n.x, n.y, n.r * 0.1, n.x, n.y, n.r);
    g.addColorStop(0, 'rgba(178,140,255,.32)'); g.addColorStop(0.7, 'rgba(255,143,184,.14)'); g.addColorStop(1, 'rgba(255,143,184,0)');
    c.fillStyle = g; c.beginPath(); c.arc(n.x, n.y, n.r, 0, 7); c.fill();
    c.save(); c.setLineDash([4, 10]); c.strokeStyle = 'rgba(178,140,255,.35)'; c.lineWidth = 2;
    c.beginPath(); c.arc(n.x, n.y, n.r, 0, 7); c.stroke(); c.restore();
    drawLabel(c, 'nebula, slows you', n.x, n.y + 6, scale);
  }

  const visible = showSolution && lv.sol ? lv.sol : placed;
  const ringed: [Kind, number, number, boolean][] = [
    ...visible.map((p) => [lv.inv[p.i], p.x, p.y, false] as [Kind, number, number, boolean]),
    ...lv.fixed.map((f) => ['fixed', f.x, f.y, false] as [Kind, number, number, boolean]),
    ['home', lv.home.x, lv.home.y, false],
  ];
  if (drag?.on) ringed.push([lv.inv[drag.i], drag.x, drag.y, true]);
  for (const [k, x, y, hot] of ringed) drawRings(c, k, x, y, hot);

  lv.rocks.forEach((o) => drawRock(c, o));
  for (const f of lv.fixed) { drawBody(c, 'fixed', f.x, f.y, K.fixed.r, t); drawLabel(c, 'fixed', f.x, f.y + K.fixed.r + 28, scale); }
  drawBody(c, 'home', lv.home.x, lv.home.y, K.home.r, t);
  drawLabel(c, 'home', lv.home.x, lv.home.y + K.home.r + 30, scale);
  for (const p of visible) {
    c.globalAlpha = showSolution ? 0.75 : 1;
    drawBody(c, lv.inv[p.i], p.x, p.y, K[lv.inv[p.i]].r, t);
    c.globalAlpha = 1;
  }

  const L = lv.L;
  c.fillStyle = '#3a3468'; c.beginPath(); c.ellipse(L.x, L.y + 12, 30, 9, 0, 0, 7); c.fill();
  c.fillStyle = 'rgba(125,255,168,.6)'; c.beginPath(); c.ellipse(L.x, L.y + 10, 18, 4, 0, 0, 7); c.fill();

  if (showSolution && solutionRun?.P) strokePath(solutionRun.P, solutionRun.cnt, 'rgba(125,255,168,.7)', 4, [10, 10]);

  if (mode === 'tutorial' && !leg.done && !fly) {
    TUT[tut.part].targets.forEach((tp, i) => {
      if (placed.some((p) => p.i === i && p.x === tp.x && p.y === tp.y) || drag?.i === i && drag.on && drag.x === tp.x && drag.y === tp.y) return;
      const k = lv.inv[i], pulse = 0.5 + 0.5 * Math.sin(t * 4);
      c.save();
      c.setLineDash([8, 8]); c.lineDashOffset = -t * 20;
      c.strokeStyle = `rgba(255,255,255,${0.55 + 0.35 * pulse})`; c.lineWidth = 3;
      c.beginPath(); c.arc(tp.x, tp.y, K[k].r + 10 + pulse * 4, 0, 7); c.stroke();
      c.restore();
    });
  }
  const probe = fly ? null : probePath();
  if (probe?.P) {
    strokePath(probe.P, probe.cnt, 'rgba(95,227,255,.6)', 3, [6, 10]);
    const ex = probe.P[(probe.cnt - 1) * 2], ey = probe.P[(probe.cnt - 1) * 2 + 1];
    if (probe.o === 'land') { c.fillStyle = PROBE_COLOR; c.beginPath(); c.arc(ex, ey, 6, 0, 7); c.fill(); }
    else drawCross(c, ex, ey, 8, 'rgba(95,227,255,.8)');
  }

  let ship: { x: number; y: number; P: Float32Array; n: number } | null = null;
  if (fly?.probe && fly.r.P) {
    const n = Math.min(fly.r.cnt, Math.floor(fly.idx) + 1);
    strokePath(fly.r.P, n, 'rgba(95,227,255,.2)', 9);
    strokePath(fly.r.P, n, PROBE_COLOR, 2.5);
    c.fillStyle = '#fff'; c.beginPath(); c.arc(fly.r.P[(n - 1) * 2], fly.r.P[(n - 1) * 2 + 1], 6, 0, 7); c.fill();
  } else if (fly && fly.r.P) {
    const n = Math.min(fly.r.cnt, Math.floor(fly.idx) + 1);
    strokePath(fly.r.P, n, 'rgba(125,255,168,.25)', 10);
    strokePath(fly.r.P, n, 'rgba(200,255,220,.9)', 3);
    ship = { x: fly.r.P[(n - 1) * 2], y: fly.r.P[(n - 1) * 2 + 1], P: fly.r.P, n };
  } else if (leg.done && leg.res && !showSolution) {
    const r = flights[flightKey()] ?? (flights[flightKey()] = simulate(lv, leg.placed, true));
    strokePath(r.P!, r.cnt, 'rgba(200,255,220,.6)', 3);
    const ex = r.P![(r.cnt - 1) * 2], ey = r.P![(r.cnt - 1) * 2 + 1];
    if (r.o === 'land') ship = { x: ex, y: ey, P: r.P!, n: r.cnt };
    else drawCross(c, ex, ey, 10, '#ff8fb8');
  } else if (!leg.done && preview?.P) {
    const P = preview.P, n = Math.min(preview.cnt, PREV + 1);
    c.lineWidth = 4; c.lineCap = 'round';
    for (let i = 0; i < n - 1; i += 3) {
      const j = Math.min(n - 1, i + 3);
      c.strokeStyle = `rgba(125,255,168,${0.95 - 0.7 * (i / PREV)})`;
      c.beginPath(); c.moveTo(P[i * 2], P[i * 2 + 1]);
      for (let q = i + 1; q <= j; q++) c.lineTo(P[q * 2], P[q * 2 + 1]);
      c.stroke();
    }
    if (preview.cnt <= PREV + 1 && preview.o !== 'land') {
      drawCross(c, P[(preview.cnt - 1) * 2], P[(preview.cnt - 1) * 2 + 1], 9, 'rgba(255,143,184,.9)');
    }
  }
  if (ship) {
    const i = Math.max(0, ship.n - 3), tilt = Math.max(-0.45, Math.min(0.45, (ship.x - ship.P[i * 2]) / 14));
    drawShip(c, ship.x, ship.y, 17, t, tilt);
  } else if (!leg.done || showSolution) drawShip(c, L.x, L.y - 5, 17, t, 0);

  particles = particles.filter((p) => (p.l -= 1 / 60) > 0);
  for (const p of particles) {
    p.x += p.vx / 60; p.y += p.vy / 60;
    c.globalAlpha = Math.min(1, p.l * 1.5); c.fillStyle = p.c;
    c.beginPath(); c.arc(p.x, p.y, p.r, 0, 7); c.fill();
  }
  pulses = pulses.filter((r) => (r.l -= 1 / 60) > 0);
  for (const r of pulses) {
    if (r.l > 1) continue; // a delayed pulse that has not started yet
    c.globalAlpha = Math.min(1, r.l); c.strokeStyle = '#7dffa8'; c.lineWidth = 4;
    c.beginPath(); c.arc(r.x, r.y, K.home.r + (1 - r.l) * 160, 0, 7); c.stroke();
  }
  popups = popups.filter((p) => (p.l -= 1 / 60) > 0);
  c.textAlign = 'center';
  for (const p of popups) {
    p.y -= 0.5;
    c.globalAlpha = Math.min(1, p.l);
    c.font = `600 ${Math.max(13 / scale, 22)}px ${FONT}`;
    c.lineWidth = 5; c.strokeStyle = 'rgba(6,7,15,.85)'; c.strokeText(p.txt, p.x, p.y);
    c.fillStyle = p.c; c.fillText(p.txt, p.x, p.y);
  }
  c.globalAlpha = 1;
  if (fly) {
    const size = Math.max(13 / scale, 22);
    c.textAlign = 'left'; c.font = `500 ${size}px ${FONT}`; c.fillStyle = fly.probe ? PROBE_COLOR : 'rgba(236,236,239,.8)';
    c.fillText(fly.probe ? `Probe −${PROBE_COST}` : `Zones +${fly.zp}`, 28, size + 22);
  }
  if (drag?.on) {
    const k = lv.inv[drag.i];
    c.globalAlpha = drag.ok ? 1 : 0.55;
    drawBody(c, k, drag.x, drag.y, K[k].r, t);
    c.globalAlpha = 1;
    if (!drag.ok && drag.inside) {
      c.strokeStyle = '#ff6b8a'; c.lineWidth = 4;
      c.beginPath(); c.arc(drag.x, drag.y, K[k].r + 10, 0, 7); c.stroke();
    }
  }
}

let lastFrame = 0;
function frame(ms: number): void {
  requestAnimationFrame(frame);
  const t = ms / 1000, dt = Math.min(0.05, t - lastFrame || 0);
  lastFrame = t;
  moveDrag(dt);
  livePreview();
  if (fly) {
    fly.idx += dt * 120 * (fly.fast ? 6 : fly.probe ? 3.4 : 1.7);
    while (!fly.probe && fly.ei < fly.r.ev.length && fly.r.ev[fly.ei][0] <= fly.idx) {
      const [, j, a, b] = fly.r.ev[fly.ei++], [k, sx, sy] = fly.r.src[j];
      fly.zs += b - a;
      const nz = Math.round(fly.r.per * fly.zs), inc = nz - fly.zp;
      fly.zp = nz;
      const stack = popups.filter((q) => q.j === j).length;
      popups.push({ j, x: sx, y: sy - K[k].r - 24 - stack * 34, txt: `+${inc} ${RING_NAME[b]}`, c: COLOR[k], l: 1.6 });
      sfx.ring(b);
    }
    if (fly.idx >= fly.r.cnt - 1) { if (fly.probe) finishProbe(); else finishFlight(); }
  }
  draw(t);
}

/* ---------- layout ---------- */
function layout(): void {
  const wrap = $('wrap');
  scale = Math.max(0.1, Math.min(wrap.clientWidth / W, wrap.clientHeight / H));
  dpr = Math.min(2, window.devicePixelRatio || 1);
  const stage = $('stage');
  stage.style.width = `${W * scale}px`;
  stage.style.height = `${H * scale}px`;
  cv.width = Math.round(W * scale * dpr);
  cv.height = Math.round(H * scale * dpr);
}

/* ---------- panel ---------- */
function renderModes(): void {
  document.querySelectorAll<HTMLButtonElement>('#modes button[data-m]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.m === mode));
  });
  $('legs').hidden = mode !== 'daily';
  $('drawerL').textContent = ({ daily: 'Today', practice: 'Practice', tutorial: 'Tutorial', endless: 'Secret mode' } as const)[mode];
  const unlocked = store.secretUnlocked();
  $('modes').classList.toggle('unlocked', unlocked);
  $('secretSub').textContent = !unlocked ? 'Locked' : endlessBusy && !endless ? 'Charting…'
    : endless && endless.played ? `Level ${endless.n} · ${fmt(endless.total)} pts` : 'Endless levels';
  const done = day.legs.filter((g) => g.done).length;
  const total = day.legs.reduce((t, g) => t + (g.res?.sc ?? 0), 0);
  $('todaySub').textContent = done === 3 ? `${total.toLocaleString('en-US')} / 1,500` : done ? `${done} of 3 legs done` : 'Daily puzzle';
}

function renderLegs(): void {
  $('legs').innerHTML = day.legs.map((g, i) =>
    `<button class="leg" data-i="${i}" aria-current="${i === cur}">Leg ${i + 1}<small>${g.done && g.res ? `${g.res.sc} pts` : i === cur ? 'Now' : 'Ready'}</small></button>`,
  ).join('');
}

function renderTray(): void {
  const lv = lvNow(), leg = legNow(), used = new Set(placed.map((p) => p.i));
  const tray = $('tray');
  tray.innerHTML = '';
  lv.inv.forEach((k, i) => {
    const b = document.createElement('button');
    b.className = 'chip' + (used.has(i) ? ' used' : '');
    b.dataset.i = String(i);
    b.setAttribute('aria-label', (used.has(i) ? 'Take back ' : 'Place ') + K[k].name);
    b.appendChild(iconCanvas(k));
    const label = document.createElement('span');
    label.innerHTML = `<b>${K[k].name}</b><small>${used.has(i) ? 'Placed' : K[k].tip}</small>`;
    b.appendChild(label);
    b.disabled = leg.done;
    tray.appendChild(b);
  });
  $<HTMLButtonElement>('launch').disabled = leg.done || !!fly;
  $<HTMLButtonElement>('clear').disabled = leg.done || !!fly;
  $<HTMLButtonElement>('probe').disabled = leg.done || !!fly;
  $('probe').hidden = mode === 'tutorial';
  $('launch').classList.toggle('nudge', mode === 'tutorial' && tut.step.startsWith('launch') && !fly);
  $('launch').textContent = leg.done ? 'Launched' : 'Launch';
}

function renderCard(): void {
  const leg = legNow(), card = $('card'), peek = $('peek');
  if (!leg.done || !leg.res || fly || mode === 'tutorial') { hideCard(); return; }
  const r = leg.res;
  card.hidden = false; peek.hidden = false;
  card.classList.toggle('tuck', cardTucked);
  peek.classList.toggle('on', cardTucked);
  peek.classList.toggle('win', r.o === 'land');
  $('peekS').textContent = `${r.sc} / ${LEG_POINTS}`;
  card.inert = cardTucked;
  $('big').textContent = `${r.sc} / ${LEG_POINTS}`;
  $('big').className = r.o === 'land' ? 'win' : '';
  const miss = r.o === 'land' ? '' : `, ${(r.d / LY).toFixed(1)} ly from home`;
  const probes = r.pp ? ` · Probes −${r.pp}` : '';
  $('sub').textContent = `${CAUSE[r.o]}${miss} · Home +${r.hp} · Zones +${r.zp}${probes}`;
  const sol = $<HTMLButtonElement>('solB');
  sol.textContent = showSolution ? 'Show my flight' : 'Show a route that works';
  sol.hidden = r.o === 'land' || !lvNow().sol;
  $('nextB').textContent = mode === 'practice' ? 'Try again' : mode === 'endless' ? (endlessBusy ? 'Charting…' : 'Next level')
    : day.legs.some((g) => !g.done) ? 'Next leg' : 'See results';
  $<HTMLButtonElement>('nextB').disabled = mode === 'endless' && endlessBusy;
}

function hideCard(): void {
  $('card').hidden = true;
  $('peek').hidden = true;
}

/** Tuck the results card into the pill, or bring it back. */
function setTucked(v: boolean): void {
  cardTucked = v;
  renderCard();
  (v ? $('peek') : $('tuckB')).focus({ preventScroll: true });
}

/** After a flight, spring the card out from the pill position. */
function popCard(): void {
  cardTucked = false;
  const card = $('card');
  card.hidden = false;
  card.classList.add('tuck');
  void card.offsetWidth; // apply the tucked state before animating out of it
  renderCard();
}

/* ---------- tutorial ---------- */
function startTutorial(): void {
  if (fly || !levels) return;
  mode = 'tutorial';
  showSolution = false;
  solutionRun = null;
  hideCard();
  tutPart(0, []);
}

/** Load a tutorial part, keeping any objects already placed (part 2 reuses part 1's planet). */
function tutPart(n: number, keep: Placed[]): void {
  tut.part = n;
  tut.step = (['place1', 'place2', 'place3'] as const)[n];
  tut.miss = '';
  tut.leg = { placed: keep, done: false, res: null };
  placed = keep.map((p) => ({ ...p }));
  delete flights[-2];
  probeRun = null;
  tutCheck();
  refresh();
}

/** The tutorial target a drag at x, y snaps onto, if it is close enough and free. */
function tutTarget(i: number, x: number, y: number): Point | null {
  if (mode !== 'tutorial') return null;
  const t = TUT[tut.part].targets[i];
  if (!t || Math.hypot(t.x - x, t.y - y) > SNAP) return null;
  return validPos(lvNow(), placed, lvNow().inv[i], t.x, t.y) ? t : null;
}

const onTargets = () => TUT[tut.part].targets.every((t, i) => placed.some((p) => p.i === i && p.x === t.x && p.y === t.y));

/** Move between "place the objects" and "now launch" as objects go on and off their targets. */
function tutCheck(): void {
  if (mode !== 'tutorial' || tut.leg.done) return;
  const n = tut.part + 1;
  tut.step = (onTargets() ? `launch${n}` : `place${n}`) as TutStep;
}

function coachAction(): void {
  if (tut.miss) {
    tut.miss = '';
    tut.leg = { placed: tut.leg.placed, done: false, res: null };
    placed = tut.leg.placed.map((p) => ({ ...p }));
    delete flights[-2];
    tutCheck();
    refresh();
  } else if (tut.step === 'land1') tutPart(1, tut.leg.placed);
  else if (tut.step === 'land2') tutPart(2, []);
  else if (tut.step === 'done') setMode('daily');
}

let coachShown = '';
function renderCoach(): void {
  const coach = $('coach');
  if (mode !== 'tutorial') { coach.hidden = true; coachShown = ''; return; }
  const r = tut.leg.res;
  const rings = r && r.zp ? ` Its rings added +${r.zp}.` : '';
  const text: Record<TutStep, string> = {
    place1: 'Get your ship home. Drag the planet onto the dotted circle. Its gravity bends your path.',
    launch1: 'The green line shows how your flight starts. It curves toward home now. Hit Launch!',
    land1: `Home! Landing is worth 200 points.${rings}`,
    place2: 'Every object has three rings. The deeper you fly through them, the more points. Move the planet to the new circle.',
    launch2: 'Now you skim its inner ring. Launch!',
    land2: `${r?.sc ?? 0} / 500, a perfect leg. Inner rings pay the most.`,
    place3: 'Most legs give you more than one object. Ring points are split between them, so place them all. Don\'t touch the sun: it burns.',
    launch3: 'Both placed. Launch!',
    done: `${r?.sc ?? 0} / 500. You're ready: three new legs every day, one launch each. Not sure? A probe shows the whole path for −50.`,
  };
  const msg = tut.miss ? `${tut.miss}. Put everything on the circles and try again.` : text[tut.step];
  const go = tut.miss ? 'Try again' : tut.step === 'done' ? "Play today's puzzle" : tut.step.startsWith('land') ? 'Next' : '';
  $('coachN').textContent = tut.step === 'done' && !tut.miss ? 'Tutorial complete' : `Tutorial ${tut.part + 1} of 3`;
  $('coachT').textContent = msg;
  const goB = $<HTMLButtonElement>('coachGo');
  goB.hidden = !go; goB.textContent = go;
  $('coachAlt').hidden = tut.step !== 'done' || !!tut.miss;
  $('coachSkip').hidden = tut.step === 'done' && !tut.miss;
  coach.hidden = false;
  coach.classList.toggle('away', !!fly);
  // Pop the bubble in again whenever its message changes.
  if (coachShown !== msg) {
    coachShown = msg;
    coach.classList.remove('pop'); void coach.offsetWidth; coach.classList.add('pop');
  }
}

function refresh(): void {
  preview = legNow().done ? null : simulate(lvNow(), placed, true);
  renderModes(); renderLegs(); renderTray(); renderCard();
  renderCoach();
  if (mode === 'tutorial') {
    $('story').textContent = `Tutorial, part ${tut.part + 1} of 3. Follow the tips on the map.`;
    return;
  }
  if (mode === 'endless') {
    const e = endless!, run = e.played ? ` Run so far: ${fmt(e.total)} points, ${e.landed} of ${e.played} landed.` : '';
    $('story').textContent = `Secret mode · Level ${e.n}. One launch, then on to the next.${run}`;
  } else if (mode === 'practice') {
    const record = practice.tries ? ` Tries: ${practice.tries} · Best: ${practice.best}.` : '';
    $('story').textContent = `Practice. Launch as many times as you like; nothing here counts toward your streak.${record}`;
  } else {
    $('story').textContent = day.legs[cur].done
      ? `Leg ${cur + 1} of 3 complete.`
      : `Leg ${cur + 1} of 3. Place your objects, check the preview, then launch.`;
  }
  const leg = legNow(), probe = probePath();
  if (probe && leg.probes) {
    const end = probe.o === 'land' ? 'landed' : `${CAUSE[probe.o].toLowerCase()}, ${(probe.d / LY).toFixed(1)} ly from home`;
    $('story').textContent += ` Last probe ${end}. Probes used: ${leg.probes} (−${PROBE_COST * leg.probes}).`;
  }
}

function goLeg(i: number): void {
  if (fly) return;
  mode = 'daily';
  cur = i;
  placed = (day.legs[i].placed ?? []).map((p) => ({ ...p }));
  probeRun = null;
  showSolution = false;
  solutionRun = null;
  refresh();
}

function changed(): void { saveDay(); tutCheck(); refresh(); }

function setMode(m: Pickable): void {
  if (fly || m === mode || !levels) return;
  if (m === 'daily') { goLeg(cur); return; }
  if (m === 'endless') { if (store.secretUnlocked()) void enterEndless(); else askPassword(); return; }
  mode = 'practice';
  placed = practice.leg.placed.map((p) => ({ ...p }));
  probeRun = null;
  showSolution = false;
  solutionRun = null;
  refresh();
}

function retryPractice(): void {
  practice.leg = { placed: practice.leg.placed, done: false, res: null };
  placed = practice.leg.placed.map((p) => ({ ...p }));
  delete flights[-1];
  probeRun = null;
  showSolution = false;
  solutionRun = null;
  refresh();
}

/* ---------- secret mode ---------- */
function askPassword(): void {
  const i = $<HTMLInputElement>('lockI');
  i.value = ''; $('lockE').textContent = '';
  open('lockM');
  setTimeout(() => i.focus(), 30);
}

function tryPassword(e: Event): void {
  e.preventDefault();
  const i = $<HTMLInputElement>('lockI');
  if (hashText(i.value.trim().toLowerCase()) === SECRET_HASH) {
    store.unlockSecret();
    $('lockM').hidden = true;
    sfx.land();
    void enterEndless();
    return;
  }
  $('lockE').textContent = 'Wrong password.';
  const f = $('lockF');
  f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
  sfx.back(); vibrate(30);
  i.select();
}

const endlessSeed = (run: string, n: number) => `endless:${run}:${n}`;
/** About 30% of levels get repulsors, like the daily "twist" days. */
const endlessLevel = (run: string, n: number) => generateLevel(endlessSeed(run, n), seedRng(endlessSeed(run, n) + 'twist')() < 0.3);

/** Start building level n+1 in the background, once per level. */
function prefetchEndless(): void {
  if (!endless || endlessNext?.n === endless.n + 1) return;
  endlessNext = { n: endless.n + 1, p: endlessLevel(endless.seed, endless.n + 1) };
}

async function enterEndless(): Promise<void> {
  if (endlessBusy) return;
  if (!endless) {
    // A new run: its own random seed, so every run's levels are different.
    endlessBusy = true; renderModes();
    const seed = Math.random().toString(36).slice(2, 10);
    const lv = await endlessLevel(seed, 1);
    endless = { seed, n: 1, lv, leg: { placed: [], done: false, res: null }, total: 0, played: 0, landed: 0 };
    store.saveEndless(endless);
    endlessBusy = false;
  }
  if (fly) return;
  mode = 'endless';
  placed = endless.leg.placed.map((p) => ({ ...p }));
  probeRun = null;
  showSolution = false;
  solutionRun = null;
  delete flights[-3];
  refresh();
  prefetchEndless();
}

async function nextEndless(): Promise<void> {
  if (!endless || endlessBusy || fly) return;
  prefetchEndless();
  endlessBusy = true; refresh();
  const lv = await endlessNext!.p;
  endlessBusy = false;
  endless.n++;
  endless.lv = lv;
  endless.leg = { placed: [], done: false, res: null };
  store.saveEndless(endless);
  endlessNext = null;
  if (mode !== 'endless') { refresh(); return; }
  placed = [];
  probeRun = null;
  showSolution = false;
  solutionRun = null;
  delete flights[-3];
  refresh();
  prefetchEndless();
}

/* ---------- input ---------- */
function toWorld(cx: number, cy: number) {
  const r = cv.getBoundingClientRect();
  return { x: (cx - r.left) / scale, y: (cy - r.top) / scale };
}

function startDrag(e: PointerEvent, i: number, from: Drag['from'], orig: Placed | null): Drag {
  unlockAudio();
  drag = {
    i, from, orig, sx: e.clientX, sy: e.clientY, on: false, x: -999, y: -999, dx: 0, dy: 0,
    ok: false, inside: false, touch: e.pointerType !== 'mouse', id: e.pointerId, fx: 0, fy: 0, ox: 0, oy: 0, moved: false,
  };
  return drag;
}

function autoPlace(i: number): Placed | null {
  const lv = lvNow(), k = lv.inv[i];
  if (mode === 'tutorial') {
    const t = TUT[tut.part].targets[i];
    if (validPos(lv, placed, k, t.x, t.y)) return { i, x: t.x, y: t.y };
  }
  for (let r = 0; r < 600; r += 30) {
    for (let a = 0; a < 12; a++) {
      const x = W / 2 + Math.cos(a * Math.PI / 6 + i) * r, y = H / 2 + Math.sin(a * Math.PI / 6 + i) * r;
      if (validPos(lv, placed, k, x, y)) return { i, x: Math.round(x), y: Math.round(y) };
    }
  }
  return null;
}

/** Where the object should sit relative to the finger: above it on touch screens. */
function dragTarget(d: Drag): [number, number] {
  if (d.touch && (d.moved || d.from !== 'board')) return [0, -TOUCH_LIFT / scale];
  return d.from === 'board' ? [d.dx, d.dy] : [0, 0];
}

/** Ease the object toward its spot relative to the finger and re-check validity. */
function moveDrag(dt: number): void {
  if (!drag?.on) return;
  const [tx, ty] = dragTarget(drag), k = 1 - Math.exp(-dt * 22);
  drag.ox += (tx - drag.ox) * k; drag.oy += (ty - drag.oy) * k;
  drag.x = drag.fx + drag.ox; drag.y = drag.fy + drag.oy;
  const t = tutTarget(drag.i, drag.x, drag.y);
  if (t) { drag.x = t.x; drag.y = t.y; }
  drag.inside = drag.x > 0 && drag.x < W && drag.y > 0 && drag.y < H;
  drag.ok = drag.inside && validPos(lvNow(), placed, lvNow().inv[drag.i], drag.x, drag.y);
}

/** Keep the preview line following the object while it is being dragged. */
function livePreview(): void {
  if (!drag?.on || !levels || legNow().done) return;
  const key = drag.ok ? `${Math.round(drag.x)},${Math.round(drag.y)}` : 'off';
  if (key === previewKey) return;
  previewKey = key;
  const list = drag.ok ? [...placed, { i: drag.i, x: drag.x, y: drag.y }] : placed;
  preview = simulate(lvNow(), list, true);
}

function placeSound(): void { sfx.place(); vibrate(10); }
function returnSound(): void { sfx.back(); }

function endDrag(e: PointerEvent): void {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag;
  drag = null;
  previewKey = '';
  document.querySelectorAll('.chip.lift').forEach((b) => b.classList.remove('lift'));
  if (e.type === 'pointercancel') { if (d.orig) placed.push(d.orig); changed(); return; }
  if (!d.on) {
    if (d.from === 'tray') { const p = autoPlace(d.i); if (p) { placed.push(p); placeSound(); } }
    else if (d.from === 'board' && d.orig) placed.push(d.orig);
    else returnSound();
  } else if (d.ok) {
    placed.push({ i: d.i, x: Math.round(d.x), y: Math.round(d.y) });
    placeSound();
  } else if (d.inside && d.orig) placed.push(d.orig);
  else returnSound();
  changed();
}

function bindInput(): void {
  $('tray').addEventListener('pointerdown', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.chip');
    if (!b || b.disabled || fly) return;
    e.preventDefault();
    const i = Number(b.dataset.i), j = placed.findIndex((p) => p.i === i);
    if (j >= 0) startDrag(e, i, 'chip', placed.splice(j, 1)[0]);
    else startDrag(e, i, 'tray', null);
    b.classList.add('lift');
  });

  cv.addEventListener('pointerdown', (e) => {
    unlockAudio();
    if (fly) { fly.fast = true; return; }
    if (!levels || legNow().done) return;
    const w = toWorld(e.clientX, e.clientY), lv = lvNow();
    const reach = e.pointerType === 'mouse' ? 10 : 26;
    let best = -1, bestD = 1e9;
    placed.forEach((p, j) => {
      const d = Math.hypot(p.x - w.x, p.y - w.y);
      if (d < K[lv.inv[p.i]].r + reach && d < bestD) { bestD = d; best = j; }
    });
    if (best < 0) return;
    e.preventDefault();
    const o = placed.splice(best, 1)[0];
    const d = startDrag(e, o.i, 'board', o);
    Object.assign(d, { on: true, x: o.x, y: o.y, ok: true, inside: true, dx: o.x - w.x, dy: o.y - w.y, fx: w.x, fy: w.y, ox: o.x - w.x, oy: o.y - w.y });
    sfx.pick(); vibrate(5);
  });

  addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id || !levels) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 7) return;
    drag.moved = true;
    const w = toWorld(e.clientX, e.clientY);
    drag.fx = w.x; drag.fy = w.y;
    if (!drag.on) {
      // Coming out of the tray: appear straight at the target spot.
      drag.on = true;
      const [tx, ty] = dragTarget(drag);
      drag.ox = tx; drag.oy = ty;
      sfx.pick();
    }
    moveDrag(0);
  });
  addEventListener('pointerup', endDrag);
  // No long-press menus or native image dragging on the game area.
  for (const el of [$('stage'), $('tray')]) {
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('dragstart', (e) => e.preventDefault());
  }
  addEventListener('pointercancel', endDrag);

  $('clear').addEventListener('click', () => { if (!fly) { placed = []; changed(); } });
  $('legs').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.leg');
    if (b) goLeg(Number(b.dataset.i));
  });
  $('launch').addEventListener('click', launch);
  const rail = $('modes'), railB = $('railB');
  const setRail = (collapsed: boolean) => {
    rail.classList.toggle('collapsed', collapsed);
    const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
    railB.setAttribute('aria-expanded', String(!collapsed));
    railB.setAttribute('aria-label', label);
    railB.title = label;
  };
  // Restore the saved state without animating, then allow transitions.
  rail.classList.add('still');
  setRail(store.railCollapsed());
  requestAnimationFrame(() => requestAnimationFrame(() => rail.classList.remove('still')));
  railB.addEventListener('click', () => {
    const collapsed = !rail.classList.contains('collapsed');
    setRail(collapsed);
    store.saveRailCollapsed(collapsed);
  });
  // Phones and tablets: the mode switch slides in from the left.
  const drawerB = $('drawerB'), scrim = $('scrim');
  const drawer = (open: boolean) => {
    rail.classList.toggle('open', open);
    scrim.classList.toggle('on', open);
    drawerB.setAttribute('aria-expanded', String(open));
    if (open) rail.querySelector<HTMLElement>('button[aria-pressed=true]')?.focus();
    else if (rail.contains(document.activeElement)) drawerB.focus();
  };
  drawerB.addEventListener('click', () => drawer(!rail.classList.contains('open')));
  scrim.addEventListener('click', () => drawer(false));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && rail.classList.contains('open')) drawer(false); });
  matchMedia('(min-width:880px) and (min-aspect-ratio:1/1)').addEventListener('change', () => drawer(false));
  $('modes').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-m]');
    if (!b) return;
    setMode(b.dataset.m as Pickable);
    if (rail.classList.contains('open')) setTimeout(() => drawer(false), 120);
  });
  $('solB').addEventListener('click', () => {
    showSolution = !showSolution;
    const lv = lvNow();
    if (showSolution && !solutionRun && lv.sol) solutionRun = simulate(lv, lv.sol, true);
    renderCard();
  });
  $('probe').addEventListener('click', sendProbe);
  $('lockF').addEventListener('submit', tryPassword);
  $('coachSkip').addEventListener('click', () => setMode('daily'));
  $('coachGo').addEventListener('click', coachAction);
  $('coachAlt').addEventListener('click', () => setMode('practice'));
  $('tuckB').addEventListener('click', () => setTucked(true));
  $('peek').addEventListener('click', () => setTucked(false));
  $('nextB').addEventListener('click', () => {
    if (mode === 'practice') { retryPractice(); return; }
    if (mode === 'endless') { void nextEndless(); return; }
    const n = day.legs.findIndex((g) => !g.done);
    if (n < 0) openStats(); else goLeg(n);
  });
}

/* ---------- flight ---------- */
function launch(): void {
  if (fly || !levels || legNow().done) return;
  unlockAudio();
  fly = { r: simulate(lvNow(), placed, true), idx: 0, fast: false, ei: 0, zp: 0, zs: 0, probe: false };
  sfx.launch();
  renderTray();
  hideCard();
  if (mode === 'tutorial') renderCoach();
}

/** Fly a probe along the whole current path. It costs PROBE_COST on this leg's final score. */
function sendProbe(): void {
  if (fly || !levels || legNow().done) return;
  unlockAudio();
  fly = { r: simulate(lvNow(), placed, true), idx: 0, fast: false, ei: 0, zp: 0, zs: 0, probe: true };
  sfx.launch();
  renderTray();
}

function finishProbe(): void {
  if (!fly || !levels) return;
  const r = fly.r;
  fly = null;
  const leg = legNow();
  leg.probes = (leg.probes ?? 0) + 1;
  leg.probeAt = placed.map((p) => ({ ...p }));
  probeRun = { key: `${mode}:${cur}`, r };
  const x = r.P![(r.cnt - 1) * 2], y = r.P![(r.cnt - 1) * 2 + 1];
  popups.push({ j: -1, x, y: y - 30, txt: r.o === 'land' ? 'Probe landed' : CAUSE[r.o], c: PROBE_COLOR, l: 2.2 });
  if (r.o === 'land') sfx.ring(3); else sfx.drift();
  saveDay();
  refresh();
}

function finishFlight(): void {
  if (!fly || !levels) return;
  const r = fly.r;
  fly = null;
  const leg = legNow(), { sc, pp } = legScore(r.sc, leg.probes ?? 0);
  const res: LegResult = { o: r.o, d: Math.round(r.d * 10) / 10, zp: r.zp, hp: r.hp, sc, ...(pp ? { pp } : {}) };
  if (mode === 'practice') practice.leg = { ...leg, placed, done: true, res };
  else if (mode === 'tutorial') tut.leg = { ...leg, placed, done: true, res };
  else if (mode === 'endless') endless!.leg = { ...leg, placed, done: true, res };
  else day.legs[cur] = { ...leg, placed, done: true, res };
  flights[flightKey()] = r;
  const x = r.P![(r.cnt - 1) * 2], y = r.P![(r.cnt - 1) * 2 + 1];
  if (r.o === 'land') {
    const { home } = lvNow();
    pulses.push({ ...home, l: 1 }, { ...home, l: 1.5 });
    sfx.land();
    vibrate([20, 40, 20]);
  } else {
    if (r.o !== 'drift' && r.o !== 'lost') {
      const col = r.o === 'burn' ? '#ffd447' : r.o === 'eaten' ? '#c86bff' : '#ff8fb8';
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * 7, v = 60 + Math.random() * 220;
        particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 0.6 + Math.random() * 0.6, r: 3 + Math.random() * 4, c: i % 3 ? col : '#fff' });
      }
      if (r.o === 'eaten') sfx.swallowed(); else sfx.crash();
    } else sfx.drift();
    vibrate(40);
  }
  if (mode === 'tutorial') {
    if (r.o === 'land') tut.step = tut.part === 0 ? 'land1' : tut.part === 1 ? 'land2' : 'done';
    else tut.miss = CAUSE[r.o];
    refresh();
    return;
  }
  if (mode === 'endless') {
    const e = endless!;
    e.played++; e.total += sc;
    if (r.o === 'land') e.landed++;
    store.saveEndless(e);
    refresh();
    popCard();
    return;
  }
  if (mode === 'practice') {
    practice.tries++;
    practice.best = Math.max(practice.best, sc);
    refresh();
    popCard();
    return;
  }
  store.saveDay(day);
  if (day.legs.every((g) => g.done)) {
    if (stats.last !== date) {
      stats.streak = stats.last === previousDay(date) ? stats.streak + 1 : 1;
      stats.best = Math.max(stats.best, stats.streak);
      stats.played++;
      stats.landed += day.legs.filter((g) => g.res?.o === 'land').length;
      stats.top = Math.max(stats.top ?? 0, dayTotal());
      stats.last = date;
      store.saveStats(stats);
    }
    setTimeout(openStats, 1400);
  }
  refresh();
  popCard();
}

/* ---------- modals ---------- */
const open = (id: string) => { $(id).hidden = false; };

function shareText(): string {
  return [
    `Alienle #${dayNumber(date)}`,
    `${fmt(dayTotal())} / ${fmt(LEG_POINTS * 3)}`,
    ...day.legs.map((g) => (g.done && g.res ? `${EMOJI[g.res.o]} ${g.res.sc}${g.probes ? ` 🛰️${g.probes > 1 ? '×' + g.probes : ''}` : ''}` : '⬛ —')),
    SITE_URL,
  ].join('\n');
}

function openStats(): void {
  const done = day.legs.every((g) => g.done);
  $('sumT').textContent = `${fmt(dayTotal())} / ${fmt(LEG_POINTS * 3)}`;
  $('sumR').innerHTML = day.legs.map((g, i) => {
    const r = g.res;
    const what = g.done && r ? (r.o === 'land' ? 'Landed' : `${(r.d / LY).toFixed(1)} ly away`) : 'Not flown yet';
    return `<div><span>Leg ${i + 1} · ${what}</span><span class="${r?.o === 'land' ? 'w' : ''}">${g.done && r ? r.sc : ''}</span></div>`;
  }).join('');
  const streak = stats.last && (stats.last === date || stats.last === previousDay(date)) ? stats.streak : 0;
  $('sumS').innerHTML = ([[streak, 'Streak'], [stats.best, 'Best streak'], [fmt(stats.top ?? 0), 'Top day']] as [number | string, string][])
    .reduce((html, [v, l]) => html + `<div><b>${escapeHtml(String(v))}</b><small>${l}</small></div>`, `<div><b>${stats.played}</b><small>Days</small></div>`);
  const box = $('shareBox');
  box.innerHTML = '';
  if (done) {
    const pre = document.createElement('pre');
    pre.textContent = shareText();
    const row = document.createElement('div');
    row.className = 'shareRow';
    // The system share sheet (Messages, group chats, other apps) where the browser has one.
    if (typeof navigator.share === 'function') {
      const s = document.createElement('button');
      s.className = 'go'; s.textContent = 'Share';
      s.addEventListener('click', () => {
        navigator.share({ text: shareText() }).catch(() => { /* sheet closed */ });
      });
      row.append(s);
    }
    const b = document.createElement('button');
    b.className = row.childElementCount ? 'ghost' : 'go'; b.textContent = 'Copy result';
    b.addEventListener('click', () => {
      navigator.clipboard.writeText(shareText()).then(
        () => { b.textContent = 'Copied!'; },
        () => {
          const range = document.createRange(); range.selectNodeContents(pre);
          const sel = getSelection(); sel?.removeAllRanges(); sel?.addRange(range);
          b.textContent = 'Selected, press copy';
        },
      );
    });
    row.append(b);
    box.append(pre, row);
  }
  open('statM');
  countdown();
}

function countdown(): void {
  const now = new Date(), midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const s = (Math.max(0, midnight.getTime() - now.getTime()) / 1000) | 0;
  $('cd').textContent = `${pad((s / 3600) | 0)}:${pad(((s / 60) | 0) % 60)}:${pad(s % 60)}`;
}

function bindModals(): void {
  document.querySelectorAll<HTMLElement>('.modal').forEach((m) => m.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target === m || target.closest('[data-close]')) m.hidden = true;
  }));
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') document.querySelectorAll<HTMLElement>('.modal').forEach((m) => { m.hidden = true; });
  });
  $('helpB').addEventListener('click', startTutorial);
  $('statB').addEventListener('click', openStats);
  $('sndB').addEventListener('click', () => { unlockAudio(); updateSound(!soundOn()); sfx.toggle(); });
}

function updateSound(on: boolean): void {
  setSoundOn(on);
  store.saveSound(on);
  $('sndW').style.display = on ? '' : 'none';
  $('sndX').style.display = on ? 'none' : '';
  $('sndB').setAttribute('aria-pressed', String(on));
}

/* ---------- boot ---------- */
async function loadDay(): Promise<void> {
  date = todayStr();
  $('meta').textContent = `#${dayNumber(date)} · ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  levels = null;
  $('load').hidden = false;
  $('stage').style.visibility = 'hidden';
  hideCard();

  let lv = store.levels(date);
  if (!lv || lv.length !== 3) {
    lv = await generateDay(date, (i) => { $('bar').style.width = `${(i / 3) * 100 + 8}%`; });
    store.saveLevels(date, lv);
  }
  $('bar').style.width = '100%';
  levels = lv;
  flights = {};
  const saved = store.day();
  day = saved && saved.date === date ? saved : { date, legs: [0, 1, 2].map(() => ({ placed: [], done: false, res: null })) };
  const next = day.legs.findIndex((g) => !g.done);
  $('load').hidden = true;
  $('stage').style.visibility = '';
  layout();
  if (mode === 'tutorial' || mode === 'endless') { cur = next < 0 ? 0 : next; refresh(); } else goLeg(next < 0 ? 0 : next);
}

export function startGame(): void {
  const saved = store.sound();
  updateSound(saved ?? !matchMedia('(pointer: coarse)').matches);
  bindInput();
  bindModals();
  new ResizeObserver(layout).observe($('wrap'));
  requestAnimationFrame(frame);
  void loadDay().then(() => { if (!store.seenHelp()) { store.markHelpSeen(); startTutorial(); } });
  // Roll over to the next puzzle at local midnight.
  setInterval(() => {
    countdown();
    if (date && todayStr() !== date && !fly) void loadDay();
  }, 1000);
  if (reduceMotion) document.documentElement.classList.add('reduce-motion');
}
