import {
  CR, CRASHES, DT, H, HIT, HOME_FALLOFF_LY, HOME_POINTS, K, LY, PROBE_COST, STEPS, V0, W, ZONE_POINTS,
  type Kind, type Outcome, type Placeable,
} from './config';

export interface Point { x: number; y: number }
export interface Rock extends Point { r: number; s: number }
export interface Nebula extends Point { r: number }
/** An object from the leg's inventory (index i) placed at x, y. */
export interface Placed extends Point { i: number }

export interface Level {
  /** Launch pad. */
  L: Point;
  /** Launch angle in radians. */
  a: number;
  home: Point;
  rocks: Rock[];
  neb: Nebula | null;
  fixed: Point[];
  inv: Placeable[];
  /** A placement the generator found that lands. */
  sol?: Placed[];
}

/** [step, source index, previous ring level, new ring level] */
export type ZoneEvent = [number, number, number, number];

export interface SimResult {
  o: Outcome;
  /** Closest approach to home's surface, in game units. */
  d: number;
  /** Number of recorded path points. */
  cnt: number;
  /** Flight path as x,y pairs, when recorded. */
  P: Float32Array | null;
  ev: ZoneEvent[];
  /** Gravity sources that score zone points: kind, x, y. */
  src: [Kind, number, number][];
  zp: number;
  hp: number;
  sc: number;
  /** Zone points per ring level. */
  per: number;
}

/**
 * Gravity strength (acceleration toward the body) at distance d.
 * Only basic arithmetic and sqrt are used so results match on every device.
 */
export function acc(k: Kind, d: number): number {
  switch (k) {
    case 'planet':
    case 'fixed': {
      const q = d / 380, q2 = q * q;
      return 3.0e6 / (d * d) / (1 + q2 * q2);
    }
    case 'home': {
      const q = d / 300, q2 = q * q;
      return 0.8e6 / (d * d) / (1 + q2 * q2);
    }
    case 'sun':
      return 5.5e5 / (d * Math.sqrt(d));
    case 'hole':
      return 1.6e8 / (d * d * d);
    case 'rep': {
      const q = d / 320, q2 = q * q;
      return -3.2e6 / (d * d) / (1 + q2 * q2);
    }
  }
}

/** Ring radii for each kind: where the pull equals 300, 120 and 45. Inner first. */
export const RINGS = {} as Record<Kind, [number, number, number]>;
for (const k of Object.keys(K) as Kind[]) {
  RINGS[k] = [300, 120, 45].map((a) => {
    let lo = K[k].r, hi = 1600;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      if (Math.abs(acc(k, m)) > a) lo = m; else hi = m;
    }
    return lo;
  }) as [number, number, number];
}

type Body = { k: Kind; x: number; y: number; r: number; zi: number };

/** Fly the ship through a level with the given placements. */
export function simulate(lv: Level, placed: Placed[], record = false): SimResult {
  const B: Body[] = [];
  let zi = 0;
  for (const p of placed) { const k = lv.inv[p.i]; B.push({ k, x: p.x, y: p.y, r: K[k].r, zi: zi++ }); }
  for (const f of lv.fixed) B.push({ k: 'fixed', x: f.x, y: f.y, r: K.fixed.r, zi: zi++ });
  B.push({ k: 'home', x: lv.home.x, y: lv.home.y, r: K.home.r, zi: -1 });

  const Z = new Array<number>(zi).fill(0);
  const ev: ZoneEvent[] = [];
  let x = lv.L.x, y = lv.L.y;
  let vx = Math.cos(lv.a) * V0, vy = Math.sin(lv.a) * V0;
  let min = 1e9, o: Outcome = 'lost', cnt = 1;
  const P = record ? new Float32Array(STEPS * 2 + 4) : null;
  const hx = lv.home.x, hy = lv.home.y, hr = K.home.r + CR, N = lv.neb;
  if (P) { P[0] = x; P[1] = y; }

  outer: for (let n = 1; n <= STEPS; n++) {
    let ax = 0, ay = 0;
    for (const b of B) {
      const dx = b.x - x, dy = b.y - y, d = Math.sqrt(dx * dx + dy * dy);
      if (b.zi >= 0) {
        const rr = RINGS[b.k];
        const l = d < rr[0] ? 3 : d < rr[1] ? 2 : d < rr[2] ? 1 : 0;
        if (l > Z[b.zi]) { if (record) ev.push([cnt - 1, b.zi, Z[b.zi], l]); Z[b.zi] = l; }
      }
      if (d < b.r + CR) { o = HIT[b.k]; break outer; }
      const m = acc(b.k, d) / d;
      ax += dx * m; ay += dy * m;
    }
    for (const r of lv.rocks) {
      const dx = r.x - x, dy = r.y - y, q = r.r + CR;
      if (dx * dx + dy * dy < q * q) { o = 'rock'; break outer; }
    }
    vx += ax * DT; vy += ay * DT;
    if (N) {
      const dx = N.x - x, dy = N.y - y;
      if (dx * dx + dy * dy < N.r * N.r) { vx *= 1 - 1.1 * DT; vy *= 1 - 1.1 * DT; }
    }
    const s2 = vx * vx + vy * vy;
    if (s2 > 1.44e6) { const f = 1200 / Math.sqrt(s2); vx *= f; vy *= f; }
    x += vx * DT; y += vy * DT;
    if (P) { P[cnt * 2] = x; P[cnt * 2 + 1] = y; }
    cnt++;
    const dx = hx - x, dy = hy - y, dd = Math.sqrt(dx * dx + dy * dy) - hr;
    if (dd < min) min = dd;
    if (x < -140 || x > W + 140 || y < -140 || y > H + 140) { o = 'drift'; break; }
  }
  if (o === 'land') min = 0;

  const d = Math.max(0, min);
  const per = ZONE_POINTS / 3 / (lv.inv.length + lv.fixed.length);
  const zp = Math.round(per * Z.reduce((a, v) => a + v, 0));
  const hp = o === 'land' ? HOME_POINTS
    : CRASHES.has(o) ? 0
    : Math.round(HOME_POINTS * Math.max(0, 1 - d / LY / HOME_FALLOFF_LY));
  return {
    o, d, cnt, P, ev,
    src: B.filter((b) => b.zi >= 0).map((b) => [b.k, b.x, b.y] as [Kind, number, number]),
    zp, hp, sc: zp + hp, per,
  };
}

/** A leg's final score: the flight's score less the probe cost, never below zero. */
export function legScore(flightScore: number, probes: number): { sc: number; pp: number } {
  const pp = PROBE_COST * probes;
  return { sc: Math.max(0, flightScore - pp), pp };
}
