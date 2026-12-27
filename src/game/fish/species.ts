// Species templates, pattern genes and rarity tiers for the fish generator (spec §3: "Every fish is
// built from a species template, pattern and colour genes, and a size and weight curve").
//
// Changing a number here changes every fish generated from a seed afterwards, so bump
// FISH_GENERATOR_VERSION in generateFish.ts when you do. Saved catches keep their generated values,
// so the collection never changes under the player.
//
// Colours are placeholders tuned to the Season 1 palette until the Product Designer's `design`
// document (AIN-68) lands; they are plain HSL triples, so swapping them touches nothing else.
import type { Rarity } from '../../config/economy';

export type PatternId =
  | 'plain'
  | 'barred'
  | 'speckled'
  | 'striped'
  | 'mottled'
  | 'spotted'
  | 'ember_spotted'
  | 'tiger'
  | 'leopard';

/** A legendary colour morph. It replaces the species colours. */
export type Morph = 'golden' | 'ghost' | 'melanistic' | 'koi';

export type TailShape = 'forked' | 'rounded' | 'square';

/** [hue 0..360, saturation 0..1, lightness 0..1]. */
export type Hsl = readonly [number, number, number];

export interface FishColors {
  base: Hsl;
  belly: Hsl;
  pattern: Hsl;
  fin: Hsl;
}

/** One point of a size curve: `cm` is the length at cumulative probability `p`. */
export interface SizeKnot {
  p: number;
  cm: number;
}

export interface SpeciesTemplate {
  id: string;
  name: string;
  /** Relative abundance in a lake (higher is more common). */
  abundance: number;
  /**
   * The size curve as quantiles: p runs 0 → 1 and cm rises. Lengths are interpolated linearly
   * between knots, so the median length is exactly the p = 0.5 knot. Knots spread wider above the
   * median than below it, which gives the long tail of big fish that trophies come from.
   */
  sizeCurve: readonly SizeKnot[];
  /** An average-condition fish of `refLengthCm` weighs `refWeightLb`; weight scales with length³. */
  refLengthCm: number;
  refWeightLb: number;
  /** Jumps clear of the water during a fight (the rig's leap arc). */
  leaps: boolean;
  colors: FishColors;
  /** Patterns a common-tier fish of this species can have. */
  commonPatterns: readonly PatternId[];
  /** Mesh proportions for the renderer: depth and girth are fractions of the body length. */
  body: { depth: number; girth: number; tail: TailShape };
}

/** Rarity tiers and their odds per fish. They sum to 1. */
export const RARITY_ODDS: Readonly<Record<Rarity, number>> = {
  common: 0.7,
  uncommon: 0.22,
  rare: 0.07,
  legendary: 0.01,
};

/** Rarity order, lowest first. */
export const RARITIES: readonly Rarity[] = ['common', 'uncommon', 'rare', 'legendary'];

/** Patterns per tier. Common patterns come from the species (`commonPatterns`). */
export const PATTERNS_BY_RARITY: Readonly<Record<Exclude<Rarity, 'common'>, readonly PatternId[]>> = {
  uncommon: ['striped', 'mottled', 'spotted'],
  rare: ['ember_spotted', 'tiger', 'leopard'],
  // A legendary fish is a colour morph wearing any non-plain pattern.
  legendary: ['barred', 'spotted', 'ember_spotted', 'tiger', 'leopard'],
};

export const MORPHS: readonly Morph[] = ['golden', 'ghost', 'melanistic', 'koi'];

export const MORPH_COLORS: Readonly<Record<Morph, FishColors>> = {
  golden: { base: [44, 0.85, 0.55], belly: [50, 0.75, 0.8], pattern: [30, 0.8, 0.38], fin: [40, 0.8, 0.5] },
  ghost: { base: [200, 0.1, 0.84], belly: [0, 0, 0.95], pattern: [205, 0.12, 0.68], fin: [200, 0.1, 0.8] },
  melanistic: { base: [230, 0.2, 0.13], belly: [230, 0.15, 0.3], pattern: [0, 0, 0.05], fin: [230, 0.2, 0.16] },
  koi: { base: [18, 0.85, 0.55], belly: [0, 0, 0.95], pattern: [0, 0, 0.96], fin: [15, 0.8, 0.6] },
};

/** Season 1 species (src/config/season1.ts lists the same ids). */
export const SPECIES: Readonly<Record<string, SpeciesTemplate>> = {
  bluegill: {
    id: 'bluegill',
    name: 'Bluegill',
    abundance: 5,
    sizeCurve: [
      { p: 0, cm: 9 },
      { p: 0.1, cm: 12 },
      { p: 0.5, cm: 16 },
      { p: 0.9, cm: 21 },
      { p: 0.99, cm: 25 },
      { p: 1, cm: 28 },
    ],
    refLengthCm: 20,
    refWeightLb: 0.36,
    leaps: false,
    colors: { base: [200, 0.35, 0.38], belly: [30, 0.8, 0.6], pattern: [210, 0.3, 0.24], fin: [200, 0.3, 0.3] },
    commonPatterns: ['barred', 'plain'],
    body: { depth: 0.48, girth: 0.17, tail: 'forked' },
  },
  yellow_perch: {
    id: 'yellow_perch',
    name: 'Yellow Perch',
    abundance: 4,
    sizeCurve: [
      { p: 0, cm: 11 },
      { p: 0.1, cm: 15 },
      { p: 0.5, cm: 20 },
      { p: 0.9, cm: 27 },
      { p: 0.99, cm: 32 },
      { p: 1, cm: 36 },
    ],
    refLengthCm: 25,
    refWeightLb: 0.45,
    leaps: false,
    colors: { base: [50, 0.65, 0.5], belly: [45, 0.4, 0.85], pattern: [100, 0.4, 0.22], fin: [20, 0.75, 0.55] },
    commonPatterns: ['barred'],
    body: { depth: 0.26, girth: 0.15, tail: 'forked' },
  },
  largemouth_bass: {
    id: 'largemouth_bass',
    name: 'Largemouth Bass',
    abundance: 3,
    sizeCurve: [
      { p: 0, cm: 18 },
      { p: 0.1, cm: 25 },
      { p: 0.5, cm: 34 },
      { p: 0.9, cm: 46 },
      { p: 0.99, cm: 55 },
      { p: 1, cm: 63 },
    ],
    refLengthCm: 40,
    refWeightLb: 2.3,
    leaps: true,
    colors: { base: [95, 0.35, 0.38], belly: [60, 0.25, 0.85], pattern: [110, 0.4, 0.18], fin: [90, 0.3, 0.35] },
    commonPatterns: ['plain', 'speckled'],
    body: { depth: 0.3, girth: 0.18, tail: 'square' },
  },
  rainbow_trout: {
    id: 'rainbow_trout',
    name: 'Rainbow Trout',
    abundance: 3,
    sizeCurve: [
      { p: 0, cm: 20 },
      { p: 0.1, cm: 27 },
      { p: 0.5, cm: 36 },
      { p: 0.9, cm: 48 },
      { p: 0.99, cm: 58 },
      { p: 1, cm: 66 },
    ],
    refLengthCm: 40,
    refWeightLb: 1.6,
    leaps: true,
    colors: { base: [170, 0.25, 0.5], belly: [340, 0.45, 0.82], pattern: [280, 0.15, 0.2], fin: [170, 0.2, 0.45] },
    commonPatterns: ['speckled'],
    body: { depth: 0.22, girth: 0.13, tail: 'square' },
  },
  channel_catfish: {
    id: 'channel_catfish',
    name: 'Channel Catfish',
    abundance: 2,
    sizeCurve: [
      { p: 0, cm: 28 },
      { p: 0.1, cm: 38 },
      { p: 0.5, cm: 50 },
      { p: 0.9, cm: 68 },
      { p: 0.99, cm: 82 },
      { p: 1, cm: 95 },
    ],
    refLengthCm: 50,
    refWeightLb: 2.7,
    leaps: false,
    colors: { base: [210, 0.12, 0.45], belly: [40, 0.15, 0.88], pattern: [220, 0.2, 0.2], fin: [210, 0.12, 0.38] },
    commonPatterns: ['speckled', 'plain'],
    body: { depth: 0.17, girth: 0.16, tail: 'forked' },
  },
};

export function speciesTemplate(id: string): SpeciesTemplate | undefined {
  return Object.prototype.hasOwnProperty.call(SPECIES, id) ? SPECIES[id] : undefined;
}

/** The ids we have templates for, in the given order. Falls back to every species if none match. */
export function knownSpeciesIds(ids: readonly string[]): string[] {
  const known = ids.filter((id) => speciesTemplate(id) !== undefined);
  return known.length > 0 ? [...new Set(known)] : Object.keys(SPECIES);
}
