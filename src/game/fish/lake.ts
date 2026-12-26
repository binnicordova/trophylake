// A lake's fish population, seeded. "Bigger than 97% of fish in today's lake" (spec §5) is computed
// on the device from this population: it is a real ranking against the lake's seeded fish, never a
// claim about other players.
import { SEASON_1 } from '../../config/season1';
import { createRng } from '../rng';
import { generateFish, rollSize, type Fish } from './generateFish';
import { knownSpeciesIds, speciesTemplate, type SpeciesTemplate } from './species';

/** A lake is seeded by a number or a string such as Today's Lake's `lake_YYYYMMDD`. */
export type LakeSeed = number | string;

export interface LakeProfile {
  key: string;
  /** Multiplies every fish's length in this lake (0.94–1.08), so some days run bigger. */
  sizeBias: number;
  /** Species with their relative abundance in this lake. */
  species: readonly { id: string; weight: number }[];
}

/** Fish measured for a lake's percentile. 1000 keeps the ranking steady to about ±1.5 points. */
export const LAKE_POPULATION = 1000;

const lakeKey = (lakeSeed: LakeSeed) => String(lakeSeed);

export function lakeProfile(lakeSeed: LakeSeed, speciesIds: readonly string[] = SEASON_1.speciesIds): LakeProfile {
  const key = lakeKey(lakeSeed);
  const rng = createRng(`lake:${key}:profile`);
  const sizeBias = Math.round(rng.range(0.94, 1.08) * 1000) / 1000;
  const species = knownSpeciesIds(speciesIds).map((id) => ({
    id,
    weight: (speciesTemplate(id) as SpeciesTemplate).abundance * rng.range(0.6, 1.4),
  }));
  return { key, sizeBias, species };
}

function pickSpecies(profile: LakeProfile, u: number): string {
  const total = profile.species.reduce((sum, s) => sum + s.weight, 0);
  let acc = 0;
  for (const s of profile.species) {
    acc += s.weight / total;
    if (u < acc) return s.id;
  }
  return (profile.species[profile.species.length - 1] as { id: string }).id;
}

/** Species and gene seed of the lake's fish number `index`. */
function lakeFishSeed(profile: LakeProfile, index: number): { speciesId: string; seed: number } {
  const rng = createRng(`lake:${profile.key}:fish:${index}`);
  return { speciesId: pickSpecies(profile, rng.next()), seed: rng.int(0, 0x7fffffff) };
}

/** The lake's fish number `index`. The same lake seed and index always give the same fish. */
export function fishInLake(lakeSeed: LakeSeed, index: number, speciesIds: readonly string[] = SEASON_1.speciesIds): Fish {
  const profile = lakeProfile(lakeSeed, speciesIds);
  const { speciesId, seed } = lakeFishSeed(profile, index);
  return generateFish(seed, speciesId, { sizeBias: profile.sizeBias });
}

export interface PercentileOptions {
  /** The lake's species pool. Defaults to Season 1. */
  speciesIds?: readonly string[];
  /** Rank against this species only ("bigger than 97% of bluegill in today's lake"). */
  speciesId?: string;
}

const cache = new Map<string, Float64Array>();
const CACHE_LIMIT = 8;

/** Sorted weights of the lake's population (or of one species in it). */
function populationWeights(lakeSeed: LakeSeed, options: PercentileOptions): Float64Array {
  const profile = lakeProfile(lakeSeed, options.speciesIds);
  const only = options.speciesId !== undefined ? speciesTemplate(options.speciesId) : undefined;
  const cacheKey = `${profile.key}|${profile.species.map((s) => s.id).join(',')}|${only?.id ?? '*'}`;
  const hit = cache.get(cacheKey);
  if (hit) return hit;

  const weights = new Float64Array(LAKE_POPULATION);
  for (let i = 0; i < LAKE_POPULATION; i += 1) {
    if (only) {
      const seed = createRng(`lake:${profile.key}:${only.id}:${i}`).int(0, 0x7fffffff);
      weights[i] = rollSize(seed, only, { sizeBias: profile.sizeBias }).weightLb;
    } else {
      const { speciesId, seed } = lakeFishSeed(profile, i);
      weights[i] = rollSize(seed, speciesTemplate(speciesId) as SpeciesTemplate, { sizeBias: profile.sizeBias }).weightLb;
    }
  }
  weights.sort();

  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(cacheKey, weights);
  return weights;
}

/**
 * The share of the lake's fish that weigh less than `weightLb`, as a whole percent from 0 to 99.
 * Build 3's share line: "Bigger than {n}% of fish in today's lake". It never says 100%.
 */
export function percentileInLake(weightLb: number, lakeSeed: LakeSeed, options: PercentileOptions = {}): number {
  if (!Number.isFinite(weightLb) || weightLb <= 0) return 0;
  const weights = populationWeights(lakeSeed, options);
  // Binary search: how many weigh strictly less.
  let lo = 0;
  let hi = weights.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((weights[mid] as number) < weightLb) lo = mid + 1;
    else hi = mid;
  }
  return Math.min(99, Math.floor((100 * lo) / weights.length));
}
