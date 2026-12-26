// The procedural fish generator (spec §3). Pure and deterministic: the same seed and species give
// the same fish on every device. It uses only + − × ÷, rounding and the seeded RNG (no Math.exp,
// Math.pow or Math.sin), because those are exact in IEEE 754 on every JS engine, so Hermes on the
// phone and V8 in CI agree to the last digit.
import type { Rarity } from '../../config/economy';
import { createRng, type Rng } from '../rng';
import {
  MORPH_COLORS,
  MORPHS,
  PATTERNS_BY_RARITY,
  RARITIES,
  RARITY_ODDS,
  speciesTemplate,
  type FishColors,
  type Hsl,
  type Morph,
  type PatternId,
  type SizeKnot,
  type SpeciesTemplate,
  type TailShape,
} from './species';

/** Bump when a change here or in species.ts changes what a seed produces. */
export const FISH_GENERATOR_VERSION = 1;

export interface FishGenes {
  pattern: PatternId;
  /** Legendary fish only. */
  morph: Morph | null;
  /** `#rrggbb` colours for the renderer's vertex colours. */
  colors: { base: string; belly: string; pattern: string; fin: string };
  /** Pattern size, 0.7–1.3. */
  patternScale: number;
  /** Pattern coverage, 0.3–1. */
  patternDensity: number;
  /** Depth and girth as fractions of the length, and the tail shape. */
  body: { depth: number; girth: number; tail: TailShape };
}

export interface Fish {
  /** FISH_GENERATOR_VERSION that made it. */
  v: number;
  seed: number;
  speciesId: string;
  rarity: Rarity;
  /** Rounded to 0.1 cm. */
  lengthCm: number;
  /** Rounded to 0.01 lb. */
  weightLb: number;
  /** Where the fish sits on its species' size curve, 0–1 (0.99 is a 1-in-100 fish). */
  sizeQuantile: number;
  genes: FishGenes;
}

export interface GenerateFishOptions {
  /** Multiplies the length, for a lake's big-fish day. Clamped to 0.5–2. Default 1. */
  sizeBias?: number;
  /** 'trophy' draws from the top 10% of the size curve (the daily trophy, the tutorial catch). */
  quality?: 'normal' | 'trophy';
}

const round1 = (v: number) => Math.round(v * 10) / 10;
const round2 = (v: number) => Math.round(v * 100) / 100;
const round3 = (v: number) => Math.round(v * 1000) / 1000;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** One independent RNG stream per gene group, so a new roll in one group never shifts the others. */
const fishRng = (seed: number, stream: string): Rng => createRng(`fish:${seed >>> 0}:${stream}`);

function sizeBiasOf(options: GenerateFishOptions): number {
  const b = options.sizeBias;
  return typeof b === 'number' && Number.isFinite(b) ? clamp(b, 0.5, 2) : 1;
}

/** Length at cumulative probability `q` (0–1), linear between the curve's knots. */
export function lengthAtQuantile(curve: readonly SizeKnot[], q: number): number {
  const first = curve[0];
  const last = curve[curve.length - 1];
  if (!first || !last) throw new Error('a size curve needs at least one knot');
  if (q <= first.p) return first.cm;
  for (let i = 1; i < curve.length; i += 1) {
    const a = curve[i - 1] as SizeKnot;
    const b = curve[i] as SizeKnot;
    if (q <= b.p) return b.p === a.p ? b.cm : a.cm + ((q - a.p) / (b.p - a.p)) * (b.cm - a.cm);
  }
  return last.cm;
}

/** Weight of an average-condition fish of `lengthCm`: it scales with length cubed. */
export function weightForLength(template: SpeciesTemplate, lengthCm: number): number {
  const r = Math.max(0, lengthCm) / template.refLengthCm;
  return template.refWeightLb * r * r * r;
}

/**
 * The size roll on its own. The lake percentile uses it to measure a thousand fish without building
 * their genes; generateFish uses it too, so both always agree.
 */
export function rollSize(
  seed: number,
  template: SpeciesTemplate,
  options: GenerateFishOptions = {},
): { lengthCm: number; weightLb: number; sizeQuantile: number } {
  const rng = fishRng(seed, 'size');
  const u = rng.next();
  const q = options.quality === 'trophy' ? 0.9 + u * 0.0999 : u;
  const lengthCm = round1(lengthAtQuantile(template.sizeCurve, q) * sizeBiasOf(options));
  // Condition factor: a triangular 0.88–1.12 around 1, so some fish are chunky and some lean.
  const condition = 0.88 + (rng.next() + rng.next()) * 0.12;
  const weightLb = Math.max(0.01, round2(weightForLength(template, lengthCm) * condition));
  return { lengthCm, weightLb, sizeQuantile: round3(q) };
}

function rollRarity(rng: Rng): Rarity {
  const u = rng.next();
  let acc = 0;
  for (const r of RARITIES) {
    acc += RARITY_ODDS[r];
    if (u < acc) return r;
  }
  return 'common';
}

/** HSL (h in degrees, s and l in 0–1) to `#rrggbb`, with arithmetic only. */
export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 1);
  const lig = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const hp = hue / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r, g, b] =
    hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = lig - c / 2;
  const hex = (v: number) => clamp(Math.round((v + m) * 255), 0, 255).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function rollColors(rng: Rng, colors: FishColors, jitter: number): FishGenes['colors'] {
  const hueShift = rng.range(-12, 12) * jitter;
  const satScale = 1 + rng.range(-0.15, 0.15) * jitter;
  const lightShift = rng.range(-0.06, 0.06) * jitter;
  const tone = (c: Hsl, k: number) => hslToHex(c[0] + hueShift * k, c[1] * satScale, c[2] + lightShift * k);
  // The belly follows the body tone only half as much, so it stays readable as the belly.
  return { base: tone(colors.base, 1), belly: tone(colors.belly, 0.5), pattern: tone(colors.pattern, 1), fin: tone(colors.fin, 1) };
}

export function generateFish(seed: number, speciesId: string, options: GenerateFishOptions = {}): Fish {
  const template = speciesTemplate(speciesId);
  if (!template) throw new Error(`unknown species "${speciesId}"`);
  const s = seed >>> 0;

  const rarity = rollRarity(fishRng(s, 'rarity'));

  const p = fishRng(s, 'pattern');
  const pattern = rarity === 'common' ? p.pick(template.commonPatterns) : p.pick(PATTERNS_BY_RARITY[rarity]);
  const morph = rarity === 'legendary' ? p.pick(MORPHS) : null;
  const patternScale = round2(p.range(0.7, 1.3));
  const patternDensity = round2(p.range(0.3, 1));

  const colors = rollColors(fishRng(s, 'color'), morph ? MORPH_COLORS[morph] : template.colors, morph ? 0.3 : 1);

  const b = fishRng(s, 'body');
  const body = {
    depth: round3(template.body.depth * b.range(0.92, 1.08)),
    girth: round3(template.body.girth * b.range(0.92, 1.08)),
    tail: template.body.tail,
  };

  return {
    v: FISH_GENERATOR_VERSION,
    seed: s,
    speciesId,
    rarity,
    ...rollSize(s, template, options),
    genes: { pattern, morph, colors, patternScale, patternDensity, body },
  };
}

export const inchesFromCm = (cm: number) => round1(cm / 2.54);

export const patternLabel = (pattern: PatternId) => pattern.replace(/_/g, '-');

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The trophy card's rarity line (spec §5): "Rare: ember-spotted", "Legendary: golden tiger". */
export function rarityLabel(fish: Pick<Fish, 'rarity' | 'genes'>): string {
  const look = fish.genes.morph ? `${fish.genes.morph} ${patternLabel(fish.genes.pattern)}` : patternLabel(fish.genes.pattern);
  return `${capitalize(fish.rarity)}: ${look}`;
}
