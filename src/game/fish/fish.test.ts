import type { Rarity } from '../../config/economy';
import { SEASON_1 } from '../../config/season1';
import { levelIdFor } from '../rng';
import {
  fishInLake,
  generateFish,
  hslToHex,
  inchesFromCm,
  isFish,
  isKnownFish,
  lakeProfile,
  lengthAtQuantile,
  percentileInLake,
  RARITIES,
  RARITY_ODDS,
  rarityLabel,
  SPECIES,
  speciesTemplate,
  weightForLength,
  type Fish,
} from './index';

const many = (n: number, speciesId: string, from = 0): Fish[] =>
  Array.from({ length: n }, (_, i) => generateFish(from + i, speciesId));

const quantile = (sorted: readonly number[], q: number) => sorted[Math.floor(q * (sorted.length - 1))] as number;

describe('species templates', () => {
  it('cover every Season 1 species', () => {
    for (const id of SEASON_1.speciesIds) expect(speciesTemplate(id)?.id).toBe(id);
  });

  it('have rising size curves from p = 0 to p = 1', () => {
    for (const t of Object.values(SPECIES)) {
      expect(t.sizeCurve[0]?.p).toBe(0);
      expect(t.sizeCurve[t.sizeCurve.length - 1]?.p).toBe(1);
      for (let i = 1; i < t.sizeCurve.length; i += 1) {
        expect(t.sizeCurve[i]!.p).toBeGreaterThan(t.sizeCurve[i - 1]!.p);
        expect(t.sizeCurve[i]!.cm).toBeGreaterThan(t.sizeCurve[i - 1]!.cm);
      }
      expect(t.commonPatterns.length).toBeGreaterThan(0);
    }
  });

  it('rarity odds sum to 1', () => {
    expect(RARITIES.reduce((sum, r) => sum + RARITY_ODDS[r], 0)).toBeCloseTo(1, 10);
  });

  it('does not treat Object.prototype keys as species', () => {
    expect(speciesTemplate('toString')).toBeUndefined();
    expect(() => generateFish(1, 'constructor')).toThrow('unknown species');
  });
});

describe('generateFish', () => {
  it('same seed gives the same fish', () => {
    for (const id of SEASON_1.speciesIds) {
      for (const seed of [0, 1, 42, 123456789, 0x7fffffff]) {
        expect(generateFish(seed, id)).toEqual(generateFish(seed, id));
      }
    }
  });

  it('different seeds give different fish', () => {
    const fish = many(200, 'bluegill');
    expect(new Set(fish.map((f) => JSON.stringify(f.genes))).size).toBe(fish.length);
    // Bluegill lengths span about 190 values at 0.1 cm, so some repeat.
    expect(new Set(fish.map((f) => f.lengthCm)).size).toBeGreaterThan(60);
  });

  // Golden values: if these change, every seeded fish changes (Today's Lake, saved seeds, the
  // tutorial catch). Only update them on purpose, together with FISH_GENERATOR_VERSION.
  it('is pinned to known values on every engine', () => {
    expect(generateFish(1, 'bluegill')).toEqual(GOLDEN_BLUEGILL_1);
    expect(generateFish(20270101, 'largemouth_bass', { quality: 'trophy' })).toMatchObject(GOLDEN_BASS_TROPHY);
  });

  it('keeps every fish inside its size curve and gives sane weights', () => {
    for (const t of Object.values(SPECIES)) {
      const min = t.sizeCurve[0]!.cm;
      const max = t.sizeCurve[t.sizeCurve.length - 1]!.cm;
      for (const f of many(2000, t.id)) {
        expect(f.lengthCm).toBeGreaterThanOrEqual(min);
        expect(f.lengthCm).toBeLessThanOrEqual(max);
        expect(f.weightLb).toBeGreaterThan(0);
        // Condition factor 0.88–1.12 around the length-weight curve.
        const ref = weightForLength(t, f.lengthCm);
        expect(f.weightLb).toBeGreaterThanOrEqual(ref * 0.88 - 0.01);
        expect(f.weightLb).toBeLessThanOrEqual(ref * 1.12 + 0.01);
        expect(f.genes.colors.base).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it('trophy quality draws from the top 10% of the curve', () => {
    for (const f of Array.from({ length: 500 }, (_, i) => generateFish(i, 'rainbow_trout', { quality: 'trophy' }))) {
      expect(f.sizeQuantile).toBeGreaterThanOrEqual(0.9);
      expect(f.lengthCm).toBeGreaterThanOrEqual(lengthAtQuantile(SPECIES.rainbow_trout!.sizeCurve, 0.9) - 0.05);
    }
  });

  it('sizeBias scales length and is clamped', () => {
    const base = generateFish(7, 'yellow_perch');
    const big = generateFish(7, 'yellow_perch', { sizeBias: 1.1 });
    expect(big.lengthCm).toBeCloseTo(base.lengthCm * 1.1, 0);
    expect(big.genes).toEqual(base.genes);
    expect(generateFish(7, 'yellow_perch', { sizeBias: Number.NaN })).toEqual(base);
    expect(generateFish(7, 'yellow_perch', { sizeBias: 100 }).lengthCm).toBeCloseTo(base.lengthCm * 2, 0);
  });

  it('legendary fish carry a morph and other tiers never do', () => {
    for (const f of many(5000, 'channel_catfish')) {
      expect(f.genes.morph !== null).toBe(f.rarity === 'legendary');
    }
  });
});

describe('distribution shape', () => {
  const N = 20000;
  const fish = many(N, 'largemouth_bass', 1_000_000);

  it('rarity tiers follow their odds', () => {
    const counts: Record<Rarity, number> = { common: 0, uncommon: 0, rare: 0, legendary: 0 };
    for (const f of fish) counts[f.rarity] += 1;
    for (const r of RARITIES) expect(Math.abs(counts[r] / N - RARITY_ODDS[r])).toBeLessThan(0.01);
    expect(counts.legendary).toBeGreaterThan(0);
  });

  it('lengths follow the size curve, with a long tail of big fish', () => {
    const t = SPECIES.largemouth_bass!;
    const lengths = fish.map((f) => f.lengthCm).sort((a, b) => a - b);
    const at = (p: number) => lengthAtQuantile(t.sizeCurve, p);
    expect(quantile(lengths, 0.1)).toBeCloseTo(at(0.1), 0);
    expect(quantile(lengths, 0.5)).toBeCloseTo(at(0.5), 0);
    expect(quantile(lengths, 0.9)).toBeCloseTo(at(0.9), 0);
    // Right-skewed: the top 1% is further above the median than the bottom 1% is below it.
    const p1 = quantile(lengths, 0.01);
    const p50 = quantile(lengths, 0.5);
    const p99 = quantile(lengths, 0.99);
    expect(p99 - p50).toBeGreaterThan(p50 - p1);
    const mean = lengths.reduce((a, b) => a + b, 0) / N;
    expect(mean).toBeGreaterThan(p50);
  });

  it('weight rises with length', () => {
    const t = SPECIES.largemouth_bass!;
    for (let cm = 18; cm < 63; cm += 1) expect(weightForLength(t, cm + 1)).toBeGreaterThan(weightForLength(t, cm));
    // A typical 40 cm bass is about 2.3 lb.
    expect(weightForLength(t, 40)).toBeCloseTo(2.3, 5);
  });
});

describe('lake population and percentileInLake', () => {
  const lake = levelIdFor('20270118');

  it('same lake seed gives the same lake and fish', () => {
    expect(lakeProfile(lake)).toEqual(lakeProfile(lake));
    expect(fishInLake(lake, 3)).toEqual(fishInLake(lake, 3));
    expect(fishInLake(lake, 3)).not.toEqual(fishInLake(lake, 4));
    expect(lakeProfile(lake).sizeBias).not.toBe(lakeProfile(levelIdFor('20270119')).sizeBias);
  });

  it('only stocks known species, and falls back to all of them', () => {
    expect(lakeProfile(lake, ['bluegill', 'not_a_fish']).species.map((s) => s.id)).toEqual(['bluegill']);
    expect(lakeProfile(lake, ['not_a_fish']).species).toHaveLength(Object.keys(SPECIES).length);
  });

  it('is deterministic and rises with weight', () => {
    let last = -1;
    for (let lb = 0; lb <= 25; lb += 0.05) {
      const p = percentileInLake(lb, lake);
      expect(p).toBe(percentileInLake(lb, lake));
      expect(p).toBeGreaterThanOrEqual(last);
      last = p;
    }
    expect(percentileInLake(0, lake)).toBe(0);
    expect(percentileInLake(-1, lake)).toBe(0);
    expect(percentileInLake(Number.NaN, lake)).toBe(0);
    expect(percentileInLake(1000, lake)).toBe(99);
  });

  it("ranks the lake's own fish about uniformly", () => {
    const ranks = Array.from({ length: 2000 }, (_, i) => percentileInLake(fishInLake(lake, 5000 + i).weightLb, lake));
    const mean = ranks.reduce((a, b) => a + b, 0) / ranks.length;
    expect(mean).toBeGreaterThan(45);
    expect(mean).toBeLessThan(55);
    expect(ranks.filter((r) => r >= 90).length / ranks.length).toBeCloseTo(0.1, 1);
  });

  it('ranks a trophy fish near the top of its species', () => {
    const trophy = generateFish(99, 'bluegill', { quality: 'trophy', sizeBias: lakeProfile(lake).sizeBias });
    expect(percentileInLake(trophy.weightLb, lake, { speciesId: 'bluegill' })).toBeGreaterThanOrEqual(80);
  });

  it('accepts number and string lake seeds', () => {
    expect(percentileInLake(2, 12345)).toBe(percentileInLake(2, '12345'));
  });
});

describe('display helpers', () => {
  it('formats the rarity line', () => {
    const base = generateFish(1, 'bluegill');
    expect(rarityLabel({ rarity: 'rare', genes: { ...base.genes, pattern: 'ember_spotted', morph: null } })).toBe('Rare: ember-spotted');
    expect(rarityLabel({ rarity: 'legendary', genes: { ...base.genes, pattern: 'tiger', morph: 'golden' } })).toBe(
      'Legendary: golden tiger',
    );
  });

  it('converts units and colours', () => {
    expect(inchesFromCm(42.3)).toBe(16.7);
    expect(hslToHex(0, 1, 0.5)).toBe('#ff0000');
    expect(hslToHex(120, 1, 0.25)).toBe('#008000');
    expect(hslToHex(-120, 1, 0.5)).toBe('#0000ff');
    expect(hslToHex(0, 0, 1)).toBe('#ffffff');
  });
});

const GOLDEN_BLUEGILL_1: Fish = {
  v: 1,
  seed: 1,
  speciesId: 'bluegill',
  rarity: 'uncommon',
  lengthCm: 19.8,
  weightLb: 0.32,
  sizeQuantile: 0.802,
  genes: {
    pattern: 'spotted',
    morph: null,
    colors: { base: '#478a95', belly: '#ee9152', pattern: '#345361', fin: '#3e6d75' },
    patternScale: 1.28,
    patternDensity: 0.8,
    body: { depth: 0.463, girth: 0.168, tail: 'forked' },
  },
};

const GOLDEN_BASS_TROPHY: Partial<Fish> = {
  rarity: 'uncommon',
  lengthCm: 47.4,
  weightLb: 3.95,
  sizeQuantile: 0.914,
  genes: {
    pattern: 'striped',
    morph: null,
    colors: { base: '#4d6e36', belly: '#dcdcc6', pattern: '#172b13', fin: '#4a6035' },
    patternScale: 1.07,
    patternDensity: 0.7,
    body: { depth: 0.298, girth: 0.181, tail: 'square' },
  },
};

describe('isFish (save validation)', () => {
  const fish = generateFish(11, 'bluegill');

  it('accepts generated fish of every species', () => {
    for (const id of Object.keys(SPECIES)) expect(isFish(generateFish(4, id))).toBe(true);
    expect(isFish(JSON.parse(JSON.stringify(fish)))).toBe(true);
  });

  it('rejects empty genes, an unknown rarity and bad numbers', () => {
    expect(isFish({ ...fish, genes: {} })).toBe(false);
    expect(isFish({ ...fish, rarity: 'mythic' })).toBe(false);
    expect(isFish({ ...fish, weightLb: -1 })).toBe(false);
    expect(isFish({ ...fish, lengthCm: Number.NaN })).toBe(false);
    expect(isFish({ ...fish, seed: '7' })).toBe(false);
    expect(isFish({ ...fish, genes: { ...fish.genes, body: { ...fish.genes.body, tail: 3 } } })).toBe(false);
    expect(isFish(null)).toBe(false);
  });

  it('keeps an unknown species as a fish, but not as a known one', () => {
    const future = { ...fish, speciesId: 'future_species' };
    expect(isFish(future)).toBe(true);
    expect(isKnownFish(future)).toBe(false);
    expect(isKnownFish(fish)).toBe(true);
  });
});
