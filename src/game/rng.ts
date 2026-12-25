// Deterministic RNG: the same seed gives the same sequence on every device and JS engine
// (Hermes, V8, JSC). Only 32-bit integer math (Math.imul, >>>), never Math.random.
import type { DateKey } from '../data/types';

export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [min, max], inclusive. */
  int(min: number, max: number): number;
  /** Float in [min, max). */
  range(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  /** Roughly normal, mean 0 and sd 1 (sum of 4 uniforms). Good enough for size curves. */
  gaussian(): number;
}

/** cyrb53-style 32-bit string hash, so string seeds ("lake_20261225:weather") are stable. */
export function hashString(input: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 ^ h2) >>> 0;
}

/** mulberry32: tiny, fast and well distributed for gameplay. */
export function createRng(seed: number | string): Rng {
  let state = (typeof seed === 'string' ? hashString(seed) : seed) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rng: Rng = {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    range: (min, max) => min + next() * (max - min),
    pick: (items) => {
      if (items.length === 0) throw new Error('pick() needs at least one item');
      return items[Math.floor(next() * items.length)] as (typeof items)[number];
    },
    gaussian: () => (next() + next() + next() + next() - 2) * Math.sqrt(3),
  };
  return rng;
}

/** UTC calendar day as `YYYYMMDD`. Everyone on the same UTC day gets the same lake. */
export function dateKeyUtc(date: Date): DateKey {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/** Spec §7 analytics `level_id` for Today's Lake. */
export const levelIdFor = (dateKey: DateKey) => `lake_${dateKey}`;

/**
 * An independent stream per purpose ("weather", "trophy", "fish:3"), so adding a new roll for one
 * system never shifts the numbers of another.
 */
export function rngForDay(dateKey: DateKey, stream: string): Rng {
  return createRng(`${levelIdFor(dateKey)}:${stream}`);
}

/** Today's Lake number shown in the daily share line ("Today's Lake #18"). Day 1 is the launch day. */
export function todaysLakeNumber(dateKey: DateKey, launchDateKey: DateKey = '20270101'): number {
  const toUtc = (k: DateKey) => Date.UTC(Number(k.slice(0, 4)), Number(k.slice(4, 6)) - 1, Number(k.slice(6, 8)));
  return Math.floor((toUtc(dateKey) - toUtc(launchDateKey)) / 86_400_000) + 1;
}
