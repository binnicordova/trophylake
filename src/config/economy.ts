// Every economy number lives here (spec §9). Remote overrides go through `resolveEconomy`, and the
// progression curve has unit tests (src/config/economy.test.ts). Gear is coin-earned only, and
// nothing here is ever sold for money (spec §6 "Never sold").

export type GearSlot = 'rod' | 'reel' | 'line' | 'lure' | 'boat';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary';

export const GEAR_SLOTS: readonly GearSlot[] = ['rod', 'reel', 'line', 'lure', 'boat'];

export const ECONOMY = {
  startingCoins: 50,
  maxLevel: 50,
  /** XP needed to reach level n is round(xpCurveBase * (n - 1) ^ xpCurveExponent). */
  xpCurveBase: 100,
  xpCurveExponent: 1.5,

  catchXp: 10,
  /** Release gives goodwill XP instead of coins. */
  releaseXpBase: 15,
  releaseXpPerLb: 5,

  sellCoinsBase: 8,
  sellCoinsPerLb: 6,
  rarityMultiplier: { common: 1, uncommon: 1.5, rare: 3, legendary: 8 } satisfies Record<Rarity, number>,

  /** Kept fish the collection holds. Generous on purpose (spec §2: no tiny storage). */
  collectionCapacity: 500,

  /**
   * Cost in coins to buy tier i (index 0 is the free starter tier). Same curve for every slot.
   * Time to each tier at typical play is pinned in src/config/progression.test.ts.
   */
  gearTierCosts: [0, 120, 350, 800, 1600, 3000],

  /** What each gear tier does (index = tier). Coin-earned only; never sold for money. */
  gearEffects: {
    /** Extra width of the reel's green zone, as a fraction of the tension bar. */
    rod: [0, 0.03, 0.06, 0.09, 0.12, 0.15],
    /** Reel-in speed multiplier. */
    reel: [1, 1.08, 1.16, 1.24, 1.32, 1.4],
    /** Seconds the line can stay out of the zone before the fish slips the hook. */
    line: [1.5, 1.7, 1.9, 2.1, 2.3, 2.5],
    /** Multiplies the wait for a bite (lower is faster). */
    lure: [1, 0.92, 0.85, 0.78, 0.72, 0.66],
    /** Multiplies fish length: better boats reach deeper water, where the bigger fish are. */
    boat: [1, 1.02, 1.04, 1.06, 1.08, 1.1],
  } satisfies Record<GearSlot, readonly number[]>,

  /** Today's Lake: attempts at the daily trophy per UTC day; gear is evened out there. */
  todaysLakeAttempts: 5,
  /** The gear tier everyone fishes with in Today's Lake (every slot but the boat). */
  todaysLakeGearTier: 2,
  /** Chance the daily trophy bites on a Today's Lake cast, and on a cast into the day's hot spot. */
  todaysLakeTrophyChance: 0.08,
  todaysLakeHotSpotChance: 0.3,

  /** Starter fake door (spec §6): 72-hour window, shown at most once per session. */
  starterWindowHours: 72,

  seasonPassTiers: 30,
  seasonXpPerTier: 100,
  seasonDailyTasks: 3,
  seasonWeeklyTasks: 5,
} as const;

type NestedKeys = 'rarityMultiplier' | 'gearTierCosts' | 'gearEffects';

export type Economy = { -readonly [K in Exclude<keyof typeof ECONOMY, NestedKeys>]: number } & {
  rarityMultiplier: Record<Rarity, number>;
  gearTierCosts: number[];
  gearEffects: Record<GearSlot, number[]>;
};

const isFiniteNonNegative = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Tighter rules for numbers where a non-negative value can still break progression. */
const RULES: Partial<Record<keyof Economy, (v: number) => boolean>> = {
  maxLevel: (v) => Number.isInteger(v) && v >= 1,
  // 0 puts everyone at maxLevel.
  xpCurveBase: (v) => v > 0,
  // Below 1, later levels cost less than earlier ones; 0 makes level 1 cost XP (0^0 = 1).
  xpCurveExponent: (v) => v >= 1,
  // 0 gives a NaN season tier.
  seasonXpPerTier: (v) => v > 0,
  // 0 switches off Keep, and spec §2 rules out tiny storage.
  collectionCapacity: (v) => Number.isInteger(v) && v >= 100,
  todaysLakeAttempts: (v) => Number.isInteger(v) && v >= 1,
  todaysLakeGearTier: (v) => Number.isInteger(v),
  todaysLakeTrophyChance: (v) => v <= 1,
  todaysLakeHotSpotChance: (v) => v <= 1,
};

/**
 * Applies remote overrides (e.g. the `economy` block of `season_config_json`). Unknown keys and
 * invalid values are ignored, so a bad remote payload can never break progression.
 */
export function resolveEconomy(overrides?: unknown): Economy {
  const base: Economy = {
    ...ECONOMY,
    rarityMultiplier: { ...ECONOMY.rarityMultiplier },
    gearTierCosts: [...ECONOMY.gearTierCosts],
    gearEffects: {
      rod: [...ECONOMY.gearEffects.rod],
      reel: [...ECONOMY.gearEffects.reel],
      line: [...ECONOMY.gearEffects.line],
      lure: [...ECONOMY.gearEffects.lure],
      boat: [...ECONOMY.gearEffects.boat],
    },
  };
  if (!overrides || typeof overrides !== 'object') return base;
  const o = overrides as Record<string, unknown>;

  for (const key of Object.keys(base) as (keyof Economy)[]) {
    const value = o[key];
    if (key === 'rarityMultiplier') {
      if (value && typeof value === 'object') {
        for (const r of Object.keys(base.rarityMultiplier) as Rarity[]) {
          const m = (value as Record<string, unknown>)[r];
          if (isFiniteNonNegative(m)) base.rarityMultiplier[r] = m;
        }
      }
    } else if (key === 'gearTierCosts') {
      if (Array.isArray(value) && value.length > 0 && value.every(isFiniteNonNegative)) {
        const costs = [...(value as number[])].sort((a, b) => a - b);
        if (costs[0] === 0) base.gearTierCosts = costs; // the starter tier stays free
      }
    } else if (key === 'gearEffects') {
      if (value && typeof value === 'object') {
        for (const slot of GEAR_SLOTS) {
          const tiers = (value as Record<string, unknown>)[slot];
          // Positive values only: a 0 reel speed or line grace would make the reel unwinnable.
          const valid = (v: unknown) => isFiniteNonNegative(v) && (slot === 'rod' || v > 0);
          if (Array.isArray(tiers) && tiers.length > 0 && tiers.every(valid)) base.gearEffects[slot] = [...(tiers as number[])];
        }
      }
    } else if (isFiniteNonNegative(value) && (RULES[key]?.(value) ?? true)) {
      (base as Record<string, unknown>)[key] = value;
    }
  }
  return base;
}

/** Total XP needed to reach `level` (level 1 needs 0). */
export function xpForLevel(level: number, e: Economy = resolveEconomy()): number {
  const n = Math.min(Math.max(Math.floor(level), 1), e.maxLevel);
  return Math.round(e.xpCurveBase * Math.pow(n - 1, e.xpCurveExponent));
}

/** Level reached with `xp` total XP, capped at maxLevel. */
export function levelForXp(xp: number, e: Economy = resolveEconomy()): number {
  let level = 1;
  while (level < e.maxLevel && xp >= xpForLevel(level + 1, e)) level += 1;
  return level;
}

export function sellValue(weightLb: number, rarity: Rarity, e: Economy = resolveEconomy()): number {
  const w = Math.max(0, weightLb);
  return Math.round((e.sellCoinsBase + w * e.sellCoinsPerLb) * e.rarityMultiplier[rarity]);
}

export type CatchChoice = 'keep' | 'release' | 'sell';

export interface CatchReward {
  coins: number;
  xp: number;
}

/** Every catch gives catch XP; Sell adds coins, Release adds goodwill XP, Keep adds the fish. */
export function catchReward(
  fish: { weightLb: number; rarity: Rarity },
  choice: CatchChoice,
  e: Economy = resolveEconomy(),
): CatchReward {
  return {
    coins: choice === 'sell' ? sellValue(fish.weightLb, fish.rarity, e) : 0,
    xp: e.catchXp + (choice === 'release' ? releaseXp(fish.weightLb, e) : 0),
  };
}

export function releaseXp(weightLb: number, e: Economy = resolveEconomy()): number {
  return Math.round(e.releaseXpBase + Math.max(0, weightLb) * e.releaseXpPerLb);
}

/** Coins to buy gear tier `tier` (any slot). `undefined` when the tier doesn't exist. */
export function gearTierCost(tier: number, e: Economy = resolveEconomy()): number | undefined {
  return e.gearTierCosts[tier];
}

/** Highest tier a slot can reach: the shorter of the cost list and that slot's effect list. */
export function maxGearTier(slot: GearSlot, e: Economy = resolveEconomy()): number {
  return Math.min(e.gearTierCosts.length, e.gearEffects[slot].length) - 1;
}

/** Coins for the next tier of `slot`, or `undefined` when it's maxed. */
export function nextGearCost(slot: GearSlot, currentTier: number, e: Economy = resolveEconomy()): number | undefined {
  return currentTier < maxGearTier(slot, e) ? gearTierCost(currentTier + 1, e) : undefined;
}

export interface GearStats {
  zoneBonus: number;
  reelSpeed: number;
  lineGraceSec: number;
  biteWaitScale: number;
  sizeBias: number;
}

/** What the player's gear does in the reel, the bite wait and the fish generator. */
export function gearStats(gear: Readonly<Record<GearSlot, number>>, e: Economy = resolveEconomy()): GearStats {
  const at = (slot: GearSlot) => {
    const tiers = e.gearEffects[slot];
    const tier = Math.min(Math.max(0, Math.floor(gear[slot] ?? 0)), tiers.length - 1);
    return tiers[tier] as number;
  };
  return { zoneBonus: at('rod'), reelSpeed: at('reel'), lineGraceSec: at('line'), biteWaitScale: at('lure'), sizeBias: at('boat') };
}

export function seasonTierForXp(seasonXp: number, e: Economy = resolveEconomy()): number {
  return Math.min(e.seasonPassTiers, Math.floor(Math.max(0, seasonXp) / e.seasonXpPerTier));
}
