import { EPOCH, type Outcome } from './config';
import type { Level, Placed } from './physics';

/** Bump when level generation changes, so old cached levels are ignored. */
const LEVEL_VERSION = 'lv4';
const DAY_KEY = 'day6';

/** sc is the leg's final score, after pp (points taken off for probes). */
export interface LegResult { o: Outcome; d: number; zp: number; hp: number; sc: number; pp?: number }
export interface LegState {
  placed: Placed[]; done: boolean; res: LegResult | null;
  /** Probes sent on this leg, and where the objects were for the latest one. */
  probes?: number; probeAt?: Placed[];
}
export interface DayState { date: string; legs: LegState[] }
/** A secret-mode run: endless generated levels, one launch each. */
export interface EndlessSave { seed: string; n: number; lv: Level; leg: LegState; total: number; played: number; landed: number }
export interface Stats { played: number; streak: number; best: number; last: string | null; landed: number; top?: number }

function get<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem('alienle:' + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function set(key: string, value: unknown): void {
  try { localStorage.setItem('alienle:' + key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
}

export const store = {
  levels: (date: string) => get<Level[]>(`${LEVEL_VERSION}:${date}`),
  saveLevels: (date: string, lv: Level[]) => set(`${LEVEL_VERSION}:${date}`, lv),
  day: () => get<DayState>(DAY_KEY),
  saveDay: (d: DayState) => set(DAY_KEY, d),
  stats: (): Stats => get<Stats>('stats') ?? { played: 0, streak: 0, best: 0, last: null, landed: 0 },
  saveStats: (s: Stats) => set('stats', s),
  sound: () => get<boolean>('sound'),
  saveSound: (on: boolean) => set('sound', on),
  seenHelp: () => !!get<number>('seen'),
  markHelpSeen: () => set('seen', 1),
  railCollapsed: () => !!get<boolean>('rail'),
  secretUnlocked: () => !!get<boolean>('secret'),
  unlockSecret: () => set('secret', true),
  endless: () => get<EndlessSave>('endless'),
  saveEndless: (e: EndlessSave) => set('endless', e),
  saveRailCollapsed: (v: boolean) => set('rail', v),
};

const pad = (n: number) => String(n).padStart(2, '0');
export { pad };

/** Today's date in the player's own time zone, as YYYY-MM-DD. */
export function todayStr(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function dayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 864e5) + 1;
}
export function previousDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return todayStr(new Date(y, m - 1, d - 1));
}
