// The seeded daily lake (spec §3 "Each day: Today's Lake"). Pure and deterministic: the same UTC
// date gives the same weather, time of day, trophy fish and casts everywhere, so every player fishes
// the same day.
//
// - 5 attempts a day: each cast is one attempt (`ECONOMY.todaysLakeAttempts`).
// - Gear is evened out: every player fishes with `todaysLakeGear()`, never their own upgrades.
// - What bites depends only on the date, the attempt number and the spot the lure lands in (one of
//   9: 3 lanes by 3 distance bands). One spot a day is the hot spot, where the trophy bites more
//   often. The share line never names the spot, so it stays spoiler-free (spec §5.3).
// - Catches come from the lake's own population with the lake's size bias, so the on-device
//   percentile (`percentileInLake(weightLb, levelId)`) ranks them fairly.
// - The day resets at UTC midnight (`msUntilUtcMidnight`).
import { gearStats, resolveEconomy, type Economy, type GearStats } from '../config/economy';
import { FISHING } from '../config/fishing';
import { SEASON_1 } from '../config/season1';
import type { AttemptResult, DailyAttempt } from '../data/DailyStatsRepo';
import type { DateKey } from '../data/types';
import { fishInLake, generateFish, knownSpeciesIds, lakeProfile, LAKE_POPULATION, type Fish } from './fish';
import { clamp, finiteOr } from './math';
import { levelIdFor, rngForDay, todaysLakeNumber } from './rng';

export type Weather = 'clear' | 'overcast' | 'drizzle' | 'fog' | 'golden';

export interface TodaysLake {
  dateKey: DateKey;
  /** Spec §7 `level_id`: `lake_YYYYMMDD`. Also the lake seed for `lakeProfile` and `percentileInLake`. */
  levelId: string;
  /** "Today's Lake #18" in the share line and the header. */
  number: number;
  weather: Weather;
  /** 0..1 position along the golden-hour light curve. */
  timeOfDay: number;
  /** The lake's size bias (`lakeProfile(levelId).sizeBias`): some days run bigger. */
  sizeBias: number;
  trophySpeciesId: string;
  /** Seed for the trophy fish's genes (pattern, colour, size). */
  trophySeed: number;
  /** The daily trophy: the same fish for every player, from the top 10% of its size curve. */
  trophy: Fish;
  /** The spot (0–8) where the trophy bites most often today. Never shown or shared. */
  hotSpot: number;
  /** The lake's species pool. */
  speciesIds: readonly string[];
}

const WEATHER: readonly Weather[] = ['clear', 'clear', 'golden', 'overcast', 'drizzle', 'fog'];

/** Spots on the water: 3 lanes (left, centre, right) by 3 distance bands (near, mid, far). */
export const SPOT_LANES = 3;
export const SPOT_BANDS = 3;
export const SPOT_COUNT = SPOT_LANES * SPOT_BANDS;

export function todaysLake(dateKey: DateKey, speciesIds: readonly string[] = SEASON_1.speciesIds): TodaysLake {
  const weather = rngForDay(dateKey, 'weather');
  const trophy = rngForDay(dateKey, 'trophy');
  const levelId = levelIdFor(dateKey);
  const known = knownSpeciesIds(speciesIds);
  const pool = known.length > 0 ? known : SEASON_1.speciesIds;
  const { sizeBias } = lakeProfile(levelId, pool);
  const trophySpeciesId = trophy.pick(pool);
  const trophySeed = trophy.int(0, 0x7fffffff);
  return {
    dateKey,
    levelId,
    number: todaysLakeNumber(dateKey),
    weather: weather.pick(WEATHER),
    timeOfDay: Math.round(weather.range(0.55, 0.95) * 1000) / 1000,
    sizeBias,
    trophySpeciesId,
    trophySeed,
    trophy: generateFish(trophySeed, trophySpeciesId, { quality: 'trophy', sizeBias }),
    hotSpot: rngForDay(dateKey, 'hot_spot').int(0, SPOT_COUNT - 1),
    speciesIds: pool,
  };
}

/**
 * Gear in Today's Lake: the same mid tier for everyone (`todaysLakeGearTier`), so results compare
 * fairly. The boat's size bias is left out: the lake's own `sizeBias` sets the size of what bites.
 */
export function todaysLakeGear(e: Economy = resolveEconomy()): GearStats {
  const t = e.todaysLakeGearTier;
  return { ...gearStats({ rod: t, reel: t, line: t, lure: t, boat: 0 }, e), sizeBias: 1 };
}

/** Where a cast lands: lane from the aim, band from the power. 0–8, near-left first. */
export function castSpot(target: { aimRad: number; power: number }): number {
  const maxAim = FISHING.cast.maxAimRad;
  const aim = clamp((finiteOr(target.aimRad, 0) + maxAim) / (2 * maxAim), 0, 1);
  const lane = Math.min(SPOT_LANES - 1, Math.floor(aim * SPOT_LANES));
  const band = Math.min(SPOT_BANDS - 1, Math.floor(clamp(finiteOr(target.power, 0), 0, 1) * SPOT_BANDS));
  return band * SPOT_LANES + lane;
}

export interface DailyCastRoll {
  /** Seconds from splash to bite, before the evened-out lure's bite-wait scale. */
  waitSec: number;
  fish: Fish;
  /** The fish is today's trophy. */
  isTrophy: boolean;
}

/**
 * What bites on Today's Lake attempt `attempt` (0-based) in `spot`. Everyone casting the same
 * attempt into the same spot on the same day gets the same fish.
 */
export function dailyCastRoll(lake: TodaysLake, attempt: number, spot: number, e: Economy = resolveEconomy()): DailyCastRoll {
  const a = clamp(Math.floor(finiteOr(attempt, 0)), 0, 99);
  const s = clamp(Math.floor(finiteOr(spot, 0)), 0, SPOT_COUNT - 1);
  const rng = rngForDay(lake.dateKey, `cast:${a}:${s}`);
  const waitSec = rng.range(FISHING.bite.minWaitSec, FISHING.bite.maxWaitSec);
  const chance = s === lake.hotSpot ? e.todaysLakeHotSpotChance : e.todaysLakeTrophyChance;
  if (rng.next() < chance) return { waitSec, fish: lake.trophy, isTrophy: true };
  // One of the lake's own fish (same species mix and size bias as the percentile population), from
  // an index range the percentile doesn't measure, so it's a fresh fish from the same curve.
  const index = rng.int(LAKE_POPULATION, 0x7fffffff);
  return { waitSec, fish: fishInLake(lake.levelId, index, lake.speciesIds), isTrophy: false };
}

/** Whether `fish` is today's trophy (the same seeded fish for every player). */
export const isTodaysTrophy = (lake: Pick<TodaysLake, 'trophySeed' | 'trophySpeciesId'>, fish: Pick<Fish, 'seed' | 'speciesId'>) =>
  fish.seed === lake.trophySeed && fish.speciesId === lake.trophySpeciesId;

/** Weight in tenths of a lb, the spec §7 `score` unit. */
export const weightTenths = (weightLb: number) => (Number.isFinite(weightLb) && weightLb > 0 ? Math.round(weightLb * 10) : 0);

/** The attempt a cast ended with: a landed fish is a catch (or the trophy), anything else a miss. */
export function attemptFor(lake: Pick<TodaysLake, 'trophySeed' | 'trophySpeciesId'>, landed: Fish | null): DailyAttempt {
  if (!landed) return { result: 'miss', weightTenthsLb: 0 };
  const result: AttemptResult = isTodaysTrophy(lake, landed) ? 'trophy' : 'catch';
  return { result, weightTenthsLb: weightTenths(landed.weightLb) };
}

/** The day's `score`: the best weight over its attempts, in tenths of a lb (0 when nothing was landed). */
export const bestScore = (attempts: readonly DailyAttempt[]) => attempts.reduce((best, a) => Math.max(best, a.weightTenthsLb), 0);

/** Milliseconds until the next UTC midnight, when Today's Lake resets. */
export function msUntilUtcMidnight(nowMs: number): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - nowMs;
}

/** "6h 42m" (or "42m" under an hour) until the reset, for "New one in 6h 42m." */
export function resetCountdown(nowMs: number): string {
  const totalMin = Math.max(1, Math.ceil(msUntilUtcMidnight(nowMs) / 60_000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}
