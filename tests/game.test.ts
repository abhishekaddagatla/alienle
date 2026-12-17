import { describe, expect, it } from 'vitest';
import { LEG_POINTS } from '../src/config';
import { generateDay, practiceLevel, validPos } from '../src/levels';
import { simulate } from '../src/physics';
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
