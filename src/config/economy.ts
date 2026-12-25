// Every economy number lives here (spec §9). Remote overrides go through `resolveEconomy`, and the
// progression curve has unit tests (src/config/economy.test.ts). Gear is coin-earned only, and
// nothing here is ever sold for money (spec §6 "Never sold").

export type GearSlot = 'rod' | 'reel' | 'lure' | 'boat';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary';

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

  sellCoinsBase: 5,
  sellCoinsPerLb: 4,
  rarityMultiplier: { common: 1, uncommon: 1.5, rare: 3, legendary: 8 } satisfies Record<Rarity, number>,

  /** Cost in coins to buy tier i (index 0 is the free starter tier). Same curve for every slot. */
  gearTierCosts: [0, 150, 400, 900, 1800, 3500],

  /** Today's Lake: attempts at the daily trophy per UTC day; gear is evened out there. */
  todaysLakeAttempts: 5,

  /** Starter fake door (spec §6): 72-hour window, shown at most once per session. */
  starterWindowHours: 72,

  seasonPassTiers: 30,
  seasonXpPerTier: 100,
  seasonDailyTasks: 3,
  seasonWeeklyTasks: 5,
} as const;

export type Economy = {
  -readonly [K in keyof typeof ECONOMY]: (typeof ECONOMY)[K] extends readonly number[]
    ? number[]
    : (typeof ECONOMY)[K] extends Record<Rarity, number>
      ? Record<Rarity, number>
      : number;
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

export function releaseXp(weightLb: number, e: Economy = resolveEconomy()): number {
  return Math.round(e.releaseXpBase + Math.max(0, weightLb) * e.releaseXpPerLb);
}

/** Coins to buy gear tier `tier` (any slot). `undefined` when the tier doesn't exist. */
export function gearTierCost(tier: number, e: Economy = resolveEconomy()): number | undefined {
  return e.gearTierCosts[tier];
}

export function seasonTierForXp(seasonXp: number, e: Economy = resolveEconomy()): number {
  return Math.min(e.seasonPassTiers, Math.floor(Math.max(0, seasonXp) / e.seasonXpPerTier));
}
