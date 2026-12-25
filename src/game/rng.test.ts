import { SEASON_1 } from '../config/season1';
import { createRng, dateKeyUtc, hashString, levelIdFor, rngForDay, todaysLakeNumber } from './rng';
import { todaysLake } from './todaysLake';

const take = (seed: number | string, n: number) => {
  const r = createRng(seed);
  return Array.from({ length: n }, () => r.next());
};

describe('seeded RNG', () => {
  it('same seed gives the same sequence', () => {
    expect(take('lake_20261225', 20)).toEqual(take('lake_20261225', 20));
    expect(take(42, 20)).toEqual(take(42, 20));
  });

  it('different seeds give different sequences', () => {
    expect(take('lake_20261225', 5)).not.toEqual(take('lake_20261226', 5));
  });

  // Golden values: if these change, every player's lake changes. Only update on purpose.
  it('is pinned to known values on every engine', () => {
    expect(hashString('lake_20261225')).toBe(3010928973);
    const r = createRng(1);
    expect([r.next(), r.next(), r.next()].map((x) => x.toFixed(10))).toEqual(GOLDEN_SEED_1);
  });

  it('stays in range', () => {
    const r = createRng('range');
    for (let i = 0; i < 2000; i += 1) {
      const f = r.next();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      const n = r.int(3, 7);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(7);
      expect(Number.isInteger(n)).toBe(true);
    }
  });

  it('streams are independent', () => {
    const a = rngForDay('20261225', 'weather').next();
    expect(rngForDay('20261225', 'trophy').next()).not.toBe(a);
    expect(rngForDay('20261225', 'weather').next()).toBe(a);
  });
});

describe('dates', () => {
  it('uses the UTC day, not the local day', () => {
    expect(dateKeyUtc(new Date('2026-12-25T00:00:00Z'))).toBe('20261225');
    expect(dateKeyUtc(new Date('2026-12-25T23:59:59Z'))).toBe('20261225');
    expect(dateKeyUtc(new Date('2026-12-25T23:30:00-05:00'))).toBe('20261226');
  });

  it('formats level ids and lake numbers', () => {
    expect(levelIdFor('20270118')).toBe('lake_20270118');
    expect(todaysLakeNumber('20270101')).toBe(1);
    expect(todaysLakeNumber('20270118')).toBe(18);
    expect(todaysLakeNumber('20270301')).toBe(60);
  });
});

describe("Today's Lake", () => {
  it('same date gives the same lake and trophy fish', () => {
    const a = todaysLake('20270118', SEASON_1.speciesIds);
    const b = todaysLake('20270118', SEASON_1.speciesIds);
    expect(a).toEqual(b);
    expect(SEASON_1.speciesIds).toContain(a.trophySpeciesId);
  });

  it('different dates give different lakes', () => {
    const days = ['20270118', '20270119', '20270120', '20270121'].map((d) => todaysLake(d, SEASON_1.speciesIds).trophySeed);
    expect(new Set(days).size).toBe(days.length);
  });
});

const GOLDEN_SEED_1 = ['0.6270739406', '0.0027357212', '0.5274470400'];
