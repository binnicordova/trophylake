// The seeded daily lake (spec §3 "Each day: Today's Lake"). Pure and deterministic: the same
// UTC date gives the same weather, time of day and trophy fish everywhere.
import type { DateKey } from '../data/types';
import { rngForDay } from './rng';

export type Weather = 'clear' | 'overcast' | 'drizzle' | 'fog' | 'golden';

export interface TodaysLake {
  dateKey: DateKey;
  weather: Weather;
  /** 0..1 position along the golden-hour light curve. */
  timeOfDay: number;
  trophySpeciesId: string;
  /** Seed for the trophy fish's genes (pattern, colour, size). */
  trophySeed: number;
  /** Median and spread of today's size curve in cm, for the on-device percentile line. */
  sizeCurve: { medianCm: number; sdCm: number };
}

const WEATHER: readonly Weather[] = ['clear', 'clear', 'golden', 'overcast', 'drizzle', 'fog'];

export function todaysLake(dateKey: DateKey, speciesIds: readonly string[]): TodaysLake {
  const weather = rngForDay(dateKey, 'weather');
  const trophy = rngForDay(dateKey, 'trophy');
  const size = rngForDay(dateKey, 'size');
  return {
    dateKey,
    weather: weather.pick(WEATHER),
    timeOfDay: Math.round(weather.range(0.55, 0.95) * 1000) / 1000,
    trophySpeciesId: trophy.pick(speciesIds),
    trophySeed: trophy.int(0, 0x7fffffff),
    sizeCurve: { medianCm: Math.round(size.range(24, 36) * 10) / 10, sdCm: Math.round(size.range(4, 8) * 10) / 10 },
  };
}
