// Progression curve at typical play (spec §9: "unit tests on the progression curve"). It answers:
// how many minutes of play until each gear upgrade? Coins come only from selling fish, and gear is
// only bought with coins: nothing that's sold for money gives power (spec §6).
import { fishInLake, generateFish } from '../game/fish';
import { catchReward, ECONOMY, GEAR_SLOTS, gearStats, nextGearCost, resolveEconomy, type GearSlot } from './economy';

/** Assumptions for "typical play". Change them only with the Product & Validation Lead. */
const TYPICAL = {
  /** Cast, about 10 s bite wait, a 10–15 s reel and the choice: about one catch every 30 s. */
  catchesPerMinute: 2,
  /** Share of catches sold; the rest are kept or released. */
  sellShare: 0.6,
};

/** Mean coins per sold fish: a reference lake's species mix, at the boat's size bias. */
function meanSellValue(sizeBias: number): number {
  let total = 0;
  const n = 2000;
  for (let i = 0; i < n; i += 1) {
    const { seed, speciesId } = fishInLake('progression-reference', i);
    total += catchReward(generateFish(seed, speciesId, { sizeBias }), 'sell').coins;
  }
  return total / n;
}

interface Purchase {
  slot: GearSlot;
  tier: number;
  minute: number;
}

/** Plays minute by minute and buys the cheapest affordable upgrade (slot order breaks ties). */
function simulate(maxMinutes = 100 * 60): Purchase[] {
  const e = resolveEconomy();
  const gear: Record<GearSlot, number> = { rod: 0, reel: 0, line: 0, lure: 0, boat: 0 };
  const sellCache = new Map<number, number>();
  let coins = e.startingCoins;
  const bought: Purchase[] = [];
  for (let minute = 0; minute <= maxMinutes; minute += 1) {
    for (;;) {
      const options = GEAR_SLOTS.map((slot) => ({ slot, cost: nextGearCost(slot, gear[slot], e) })).filter(
        (o): o is { slot: GearSlot; cost: number } => o.cost !== undefined,
      );
      if (options.length === 0) return bought;
      const cheapest = options.reduce((a, b) => (b.cost < a.cost ? b : a));
      if (coins < cheapest.cost) break;
      coins -= cheapest.cost;
      gear[cheapest.slot] += 1;
      bought.push({ slot: cheapest.slot, tier: gear[cheapest.slot], minute });
    }
    const bias = gearStats(gear, e).sizeBias;
    if (!sellCache.has(bias)) sellCache.set(bias, meanSellValue(bias));
    coins += TYPICAL.catchesPerMinute * TYPICAL.sellShare * (sellCache.get(bias) as number);
  }
  return bought;
}

const purchases = simulate();
/** Minutes until every slot has reached `tier`. */
const allAt = (tier: number) => Math.max(...GEAR_SLOTS.map((s) => purchases.find((p) => p.slot === s && p.tier === tier)?.minute ?? Infinity));

describe('progression at typical play', () => {
  it('buys every upgrade eventually', () => {
    expect(purchases).toHaveLength(GEAR_SLOTS.length * (ECONOMY.gearTierCosts.length - 1));
  });

  it('gives the first upgrade inside the first session', () => {
    expect(purchases[0]!.minute).toBeLessThanOrEqual(5);
  });

  it('matches the pinned schedule (minutes of play until every slot reaches each tier)', () => {
    const schedule = [1, 2, 3, 4, 5].map(allAt);
    expect(schedule).toEqual(EXPECTED_ALL_SLOTS_AT_TIER);
  });

  it('stays inside the design targets', () => {
    expect(allAt(1)).toBeLessThanOrEqual(45); // every slot upgraded once in the first day or two
    expect(allAt(2)).toBeLessThanOrEqual(3 * 60);
    // Maxed gear takes most of a season at 20–30 minutes a day, so coins keep mattering.
    expect(allAt(5)).toBeGreaterThanOrEqual(10 * 60);
    expect(allAt(5)).toBeLessThanOrEqual(40 * 60);
  });

  it('every upgrade costs coins, and the cost rises with the tier', () => {
    for (const slot of GEAR_SLOTS) {
      for (let tier = 0; tier < ECONOMY.gearTierCosts.length - 1; tier += 1) {
        expect(nextGearCost(slot, tier)!).toBeGreaterThan(0);
        if (tier > 0) expect(nextGearCost(slot, tier)!).toBeGreaterThan(nextGearCost(slot, tier - 1)!);
      }
    }
  });
});

/** Minutes of play until all five slots reach tier 1, 2, 3, 4 and 5. */
const EXPECTED_ALL_SLOTS_AT_TIER = [26, 105, 280, 623, 1249];
