/** World size in game units. The canvas scales this to fit the screen. */
export const W = 1000;
export const H = 1150;

/** Physics step (seconds) and the number of steps before a flight times out. */
export const DT = 1 / 120;
export const STEPS = 1440;
/** How much of the flight the preview line shows. */
export const PREVIEW_FRACTION = 0.2;
export const PREV = Math.round(STEPS * PREVIEW_FRACTION);
/** Launch speed, units per second. */
export const V0 = 230;
/** Game units per light year, used for the "x ly away" score. */
export const LY = 40;
/** Radius of the ship for collisions. */
export const CR = 7;
/** Random placements the level checker tries per candidate level. */
export const SAMPLES = 240;

/** Day #1 of Alienle. */
export const EPOCH = Date.UTC(2026, 11, 16);

/** Points available per leg. */
export const HOME_POINTS = 200;
export const ZONE_POINTS = 300;
export const LEG_POINTS = HOME_POINTS + ZONE_POINTS;
/** Distance (light years) at which a miss stops earning home points. */
export const HOME_FALLOFF_LY = 20;
/** Points taken off a leg for each probe sent before the real launch. */
export const PROBE_COST = 50;

export type Placeable = 'planet' | 'sun' | 'hole' | 'rep';
export type Kind = Placeable | 'fixed' | 'home';
export type Outcome = 'land' | 'burn' | 'eaten' | 'crash' | 'rock' | 'drift' | 'lost';

export interface KindInfo {
  r: number;
  name: string;
  tip: string;
}

export const K: Record<Kind, KindInfo> = {
  planet: { r: 18, name: 'Planet', tip: 'Medium pull, short range' },
  sun: { r: 26, name: 'Sun', tip: 'Strong, long range, burns' },
  hole: { r: 11, name: 'Black hole', tip: 'Huge pull up close' },
  rep: { r: 16, name: 'Repulsor', tip: 'Pushes you away' },
  fixed: { r: 22, name: 'Fixed planet', tip: "Already there, can't move" },
  home: { r: 26, name: 'Home', tip: 'Land here' },
};

/** What happens when the ship touches each kind of body. */
export const HIT: Record<Kind, Outcome> = {
  planet: 'crash',
  fixed: 'crash',
  rep: 'crash',
  sun: 'burn',
  hole: 'eaten',
  home: 'land',
};

export const CRASHES: ReadonlySet<Outcome> = new Set<Outcome>(['burn', 'eaten', 'crash', 'rock']);

export const CAUSE: Record<Outcome, string> = {
  land: 'Landed',
  burn: 'Burned up in a sun',
  eaten: 'Pulled into a black hole',
  crash: 'Crashed into a planet',
  rock: 'Hit an asteroid',
  drift: 'Drifted out of bounds',
  lost: 'Ran out of time',
};

/** The public site, added to the end of shared results. */
export const SITE_URL = 'https://alienle.vercel.app';

export const EMOJI: Record<Outcome, string> = {
  land: '🏠',
  burn: '🔥',
  eaten: '🕳️',
  crash: '💥',
  rock: '💥',
  drift: '🌌',
  lost: '🌌',
};

export const COLOR: Record<Kind, string> = {
  planet: '#ff8fb8',
  sun: '#ffd447',
  hole: '#ffa36c',
  rep: '#5fe3ff',
  fixed: '#8ea2ff',
  home: '#7dffa8',
};

export const RING_NAME = ['', 'outer ring', 'middle ring', 'inner ring'] as const;

/** Font stack used for canvas text; matches the CSS. */
export const FONT = '"Helvetica Neue", Helvetica, "Inter Tight", Arial, sans-serif';
