import { H, K, LY, SAMPLES, W, type Placeable } from './config';
import { simulate, type Level, type Placed, type Point, type Rock, type Nebula } from './physics';
import { seedRng, type Rng } from './rng';

export const far = (p: Point, q: Point, m: number): boolean => {
  const dx = p.x - q.x, dy = p.y - q.y;
  return dx * dx + dy * dy > m * m;
};

/** Can an object of this kind go at x, y without overlapping anything? */
export function validPos(lv: Level, list: Placed[], k: Placeable, x: number, y: number): boolean {
  const r = K[k].r, p = { x, y };
  if (x < r + 12 || x > W - r - 12 || y < r + 12 || y > H - r - 12) return false;
  if (!far(p, lv.L, r + 90) || !far(p, lv.home, r + K.home.r + 30)) return false;
  for (const o of lv.rocks) if (!far(p, o, r + o.r + 8)) return false;
  for (const f of lv.fixed) if (!far(p, f, r + K.fixed.r + 8)) return false;
  for (const q of list) if (!far(p, q, r + K[lv.inv[q.i]].r + 8)) return false;
  return true;
}

function randomPlacement(lv: Level, rng: Rng): Placed[] {
  const out: Placed[] = [];
  lv.inv.forEach((k, i) => {
    if (rng() > 0.8 && !(i === lv.inv.length - 1 && !out.length)) return;
    for (let t = 0; t < 20; t++) {
      const x = rng() * W, y = rng() * H;
      if (validPos(lv, out, k, x, y)) { out.push({ i, x: Math.round(x), y: Math.round(y) }); break; }
    }
  });
  return out;
}

const PATTERNS: Placeable[][] = [
  ['planet', 'planet'], ['planet', 'sun'], ['sun', 'hole'], ['planet', 'hole'],
  ['planet', 'sun', 'hole'], ['planet', 'planet', 'hole'], ['sun', 'planet', 'planet'],
];

const yieldToBrowser = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Build one level from a seed. A candidate is kept only if the straight flight
 * misses home, and between 1 and 7 of 240 random placements land, so every
 * level is solvable and roughly equally hard.
 */
export async function generateLevel(seed: string, twist: boolean): Promise<Level> {
  const rng = seedRng(seed), R = (a: number, b: number) => a + rng() * (b - a);
  let backup: { lv: Level; w: number } | null = null;

  for (let att = 0; att < 300; att++) {
    if (att % 2 === 0) await yieldToBrowser();
    const side = (rng() * 4) | 0, t = R(0.18, 0.82);
    let L: Point, inward: number;
    if (side === 0) { L = { x: t * W, y: H - 80 }; inward = -Math.PI / 2; }
    else if (side === 1) { L = { x: t * W, y: 80 }; inward = Math.PI / 2; }
    else if (side === 2) { L = { x: 80, y: t * H }; inward = 0; }
    else { L = { x: W - 80, y: t * H }; inward = Math.PI; }
    L.x = Math.round(L.x); L.y = Math.round(L.y);

    const home = { x: Math.round(R(130, W - 130)), y: Math.round(R(130, H - 130)) };
    const dx = home.x - L.x, dy = home.y - L.y, dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 620) continue;
    const toH = Math.atan2(dy, dx), a = toH + (rng() < 0.5 ? -1 : 1) * R(0.5, 1.05);
    if (Math.cos(a - inward) < 0.25) continue;

    const rocks: Rock[] = [], n = 9 + ((rng() * 5) | 0), hr = K.home.r;
    for (let k = 0, tr = 0; k < n && tr < 200; tr++) {
      const r = Math.round(R(10, 22));
      let p: Point;
      if (k < 3) {
        const u = R(0.2, 0.85), off = R(-160, 160);
        p = { x: L.x + dx * u - Math.sin(toH) * off, y: L.y + dy * u + Math.cos(toH) * off };
      } else if (k < 5) {
        const an = R(0, Math.PI * 2), q = R(hr + 70, hr + 170);
        p = { x: home.x + Math.cos(an) * q, y: home.y + Math.sin(an) * q };
      } else p = { x: R(40, W - 40), y: R(40, H - 40) };
      p.x = Math.round(p.x); p.y = Math.round(p.y);
      if (far(p, L, r + 110) && far(p, home, r + hr + 55) && rocks.every((o) => far(p, o, r + o.r + 40))
        && p.x > r + 20 && p.x < W - r - 20 && p.y > r + 20 && p.y < H - r - 20) {
        rocks.push({ ...p, r, s: (rng() * 1e9) | 0 });
        k++;
      }
    }

    let neb: Nebula | null = null;
    if (rng() < 0.7) {
      const r = Math.round(R(90, 140)), p = { x: Math.round(R(r, W - r)), y: Math.round(R(r, H - r)) };
      if (far(p, L, r + 60) && far(p, home, r + 60)) neb = { ...p, r };
    }

    const fixed: Point[] = [];
    for (let f = 0; f < 2; f++) {
      if (rng() < 0.55) {
        const p = { x: Math.round(R(80, W - 80)), y: Math.round(R(80, H - 80)) };
        if (far(p, L, 200) && far(p, home, 170) && rocks.every((o) => far(p, o, o.r + 45)) && fixed.every((o) => far(p, o, 220))) fixed.push(p);
      }
    }

    const inv = [...PATTERNS[(rng() * PATTERNS.length) | 0]];
    if (twist) { if (inv.length < 3) inv.push('rep'); else inv[2] = 'rep'; }

    const lv: Level = { L, a, home, rocks, neb, fixed, inv };
    const base = simulate(lv, []);
    if (base.o === 'land' || base.d < 4 * LY) continue;

    let wins = 0, sol: Placed[] | null = null;
    for (let s = 0; s < SAMPLES; s++) {
      const pl = randomPlacement(lv, rng);
      if (!pl.length) continue;
      if (simulate(lv, pl).o === 'land') { wins++; if (!sol) sol = pl; }
    }
    if (sol) {
      lv.sol = sol;
      if (wins >= 1 && wins <= 7) return lv;
      if (!backup || Math.abs(wins - 4) < Math.abs(backup.w - 4)) backup = { lv, w: wins };
      if (att > 60) return backup.lv;
    }
  }
  if (!backup) throw new Error(`Could not generate a level for ${seed}`);
  return backup.lv;
}

/**
 * A fixed, gentle level for practice mode: open space, a few asteroids, and a
 * planet and a sun to place. It never changes, so players can learn on it.
 */
export function practiceLevel(): Level {
  const lv: Level = {
    L: { x: 160, y: 1030 },
    a: -1.0,
    home: { x: 790, y: 300 },
    rocks: [
      { x: 560, y: 720, r: 16, s: 11 },
      { x: 330, y: 420, r: 14, s: 12 },
      { x: 820, y: 640, r: 18, s: 13 },
    ],
    neb: null,
    fixed: [],
    inv: ['planet', 'sun'],
  };
  const rng = seedRng('practice');
  for (let s = 0; s < 4000 && !lv.sol; s++) {
    const pl = randomPlacement(lv, rng);
    if (pl.length && simulate(lv, pl).o === 'land') lv.sol = pl;
  }
  return lv;
}

/** The day's three levels. Repulsor "twist" days happen about 30% of the time. */
export async function generateDay(date: string, onProgress?: (done: number) => void): Promise<Level[]> {
  const twist = seedRng(date + 'twist')() < 0.3;
  const out: Level[] = [];
  for (let i = 0; i < 3; i++) {
    onProgress?.(i);
    out.push(await generateLevel(`${date}:${i}`, twist));
  }
  onProgress?.(3);
  return out;
}

/** One part of the tutorial: a fixed level and where each of its objects should go. */
export interface TutorialPart { lv: Level; targets: Point[] }

/**
 * The first-visit tutorial, in three short flights. The target spots were
 * found by search and are checked in the tests:
 * 1. one planet that bends the path home through its outer ring,
 * 2. the same planet moved so the path goes through its inner ring,
 * 3. a planet and a sun, both through their inner rings.
 */
export function tutorialParts(): TutorialPart[] {
  const open = (inv: Placeable[]): Level => ({
    L: { x: 170, y: 1010 }, a: -1.25, home: { x: 780, y: 300 }, rocks: [], neb: null, fixed: [], inv,
  });
  return [
    { lv: open(['planet']), targets: [{ x: 390, y: 910 }] },
    { lv: open(['planet']), targets: [{ x: 450, y: 550 }] },
    { lv: open(['planet', 'sun']), targets: [{ x: 160, y: 810 }, { x: 340, y: 750 }] },
  ];
}
