import { describe, expect, it } from 'vitest';
import { LEG_POINTS, PROBE_COST } from '../src/config';
import { generateDay, practiceLevel, tutorialParts, validPos } from '../src/levels';
import { legScore, simulate } from '../src/physics';
import { dayNumber, previousDay } from '../src/storage';

const DATES = ['2026-12-17', '2027-01-01', '2027-03-15'];

describe('daily levels', () => {
  it.each(DATES)('every leg on %s has a route that lands', async (date) => {
    const levels = await generateDay(date);
    expect(levels).toHaveLength(3);
    for (const lv of levels) {
      expect(lv.sol).toBeDefined();
      const run = simulate(lv, lv.sol!);
      expect(run.o).toBe('land');
      expect(run.sc).toBeGreaterThanOrEqual(200);
      expect(run.sc).toBeLessThanOrEqual(LEG_POINTS);
      for (const p of lv.sol!) {
        const others = lv.sol!.filter((q) => q !== p);
        expect(validPos(lv, others, lv.inv[p.i], p.x, p.y)).toBe(true);
      }
    }
  });

  it('gives everyone the same levels for the same day', async () => {
    const a = await generateDay('2027-02-02');
    const b = await generateDay('2027-02-02');
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('does not land without help', async () => {
    const [lv] = await generateDay('2027-02-03');
    expect(simulate(lv, []).o).not.toBe('land');
  });
});

describe('practice level', () => {
  it('has a route that lands and needs at least one object', () => {
    const lv = practiceLevel();
    expect(lv.sol).toBeDefined();
    expect(simulate(lv, lv.sol!).o).toBe('land');
    expect(simulate(lv, []).o).not.toBe('land');
  });
});

describe('dates', () => {
  it('numbers days from the launch date', () => {
    expect(dayNumber('2026-12-16')).toBe(1);
    expect(dayNumber('2026-12-17')).toBe(2);
  });
  it('finds the previous day across month and year boundaries', () => {
    expect(previousDay('2027-01-01')).toBe('2026-12-31');
    expect(previousDay('2027-03-01')).toBe('2027-02-28');
  });
});

describe('probes', () => {
  it('takes the probe cost off the leg score for each probe', () => {
    expect(legScore(400, 0)).toEqual({ sc: 400, pp: 0 });
    expect(legScore(400, 1)).toEqual({ sc: 400 - PROBE_COST, pp: PROBE_COST });
    expect(legScore(400, 3)).toEqual({ sc: 400 - 3 * PROBE_COST, pp: 3 * PROBE_COST });
  });
  it('never scores below zero', () => {
    expect(legScore(30, 2).sc).toBe(0);
  });
});

describe('tutorial', () => {
  const parts = tutorialParts();
  const onTargets = (i: number) => parts[i].targets.map((t, j) => ({ i: j, ...t }));

  it('does not land without help', () => {
    expect(simulate(parts[0].lv, []).o).not.toBe('land');
  });
  it('lands from every set of target spots, and the spots are legal', () => {
    parts.forEach((part, i) => {
      const pl = onTargets(i);
      expect(simulate(part.lv, pl).o).toBe('land');
      for (const p of pl) expect(validPos(part.lv, pl.filter((q) => q !== p), part.lv.inv[p.i], p.x, p.y)).toBe(true);
    });
  });
  it('scores more as it goes: outer ring first, then perfect legs', () => {
    const sc = parts.map((part, i) => simulate(part.lv, onTargets(i)).sc);
    expect(sc[0]).toBeLessThan(LEG_POINTS);
    expect(sc[1]).toBe(LEG_POINTS);
    expect(sc[2]).toBe(LEG_POINTS);
  });
});
