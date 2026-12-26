import {
  catchReward,
  ECONOMY,
  GEAR_SLOTS,
  gearStats,
  gearTierCost,
  levelForXp,
  maxGearTier,
  nextGearCost,
  releaseXp,
  resolveEconomy,
  seasonTierForXp,
  sellValue,
  xpForLevel,
} from './economy';

describe('progression curve', () => {
  it('starts at level 1 with 0 XP', () => {
    expect(xpForLevel(1)).toBe(0);
    expect(levelForXp(0)).toBe(1);
  });

  it('matches the documented values', () => {
    expect(xpForLevel(2)).toBe(100);
    expect(xpForLevel(5)).toBe(800);
    expect(xpForLevel(10)).toBe(2700);
  });

  it('is strictly increasing and each level costs more than the last', () => {
    let prevTotal = -1;
    let prevStep = 0;
    for (let level = 1; level <= ECONOMY.maxLevel; level += 1) {
      const total = xpForLevel(level);
      expect(total).toBeGreaterThan(prevTotal);
      if (level > 2) expect(total - prevTotal).toBeGreaterThanOrEqual(prevStep);
      prevStep = total - prevTotal;
      prevTotal = total;
    }
  });

  it('levelForXp inverts xpForLevel and caps at maxLevel', () => {
    for (let level = 1; level <= ECONOMY.maxLevel; level += 1) {
      expect(levelForXp(xpForLevel(level))).toBe(level);
      if (level > 1) expect(levelForXp(xpForLevel(level) - 1)).toBe(level - 1);
    }
    expect(levelForXp(Number.MAX_SAFE_INTEGER)).toBe(ECONOMY.maxLevel);
  });

  it('reaches level 2 within the first session (about 10 catches)', () => {
    expect(xpForLevel(2)).toBeLessThanOrEqual(ECONOMY.catchXp * 10);
  });
});

describe('rewards', () => {
  it('sell value grows with weight and rarity', () => {
    expect(sellValue(4.2, 'common')).toBe(33);
    expect(sellValue(4.2, 'rare')).toBeGreaterThan(sellValue(4.2, 'uncommon'));
    expect(sellValue(-3, 'common')).toBe(ECONOMY.sellCoinsBase);
  });

  it('release gives goodwill XP', () => {
    expect(releaseXp(2)).toBe(25);
    expect(releaseXp(0)).toBe(ECONOMY.releaseXpBase);
  });

  it('gear tiers get more expensive and tier 0 is free', () => {
    expect(gearTierCost(0)).toBe(0);
    for (let t = 1; t < ECONOMY.gearTierCosts.length; t += 1) {
      expect(gearTierCost(t)!).toBeGreaterThan(gearTierCost(t - 1)!);
    }
    expect(gearTierCost(99)).toBeUndefined();
  });

  it('a catch gives catch XP, and Sell or Release add their reward', () => {
    const fish = { weightLb: 2, rarity: 'uncommon' as const };
    expect(catchReward(fish, 'keep')).toEqual({ coins: 0, xp: ECONOMY.catchXp });
    expect(catchReward(fish, 'sell')).toEqual({ coins: sellValue(2, 'uncommon'), xp: ECONOMY.catchXp });
    expect(catchReward(fish, 'release')).toEqual({ coins: 0, xp: ECONOMY.catchXp + releaseXp(2) });
  });

  it('every gear slot has an effect per tier, and upgrades only help', () => {
    for (const slot of GEAR_SLOTS) {
      const tiers = ECONOMY.gearEffects[slot];
      expect(tiers).toHaveLength(ECONOMY.gearTierCosts.length);
      for (let t = 1; t < tiers.length; t += 1) {
        // The lure shortens the bite wait; everything else grows.
        if (slot === 'lure') expect(tiers[t]!).toBeLessThan(tiers[t - 1]!);
        else expect(tiers[t]!).toBeGreaterThan(tiers[t - 1]!);
      }
    }
  });

  it('gear stats read the tier, clamped to the range', () => {
    const start = gearStats({ rod: 0, reel: 0, line: 0, lure: 0, boat: 0 });
    expect(start).toEqual({ zoneBonus: 0, reelSpeed: 1, lineGraceSec: 1.5, biteWaitScale: 1, sizeBias: 1 });
    const maxed = gearStats({ rod: 99, reel: 5, line: 5, lure: 5, boat: -3 });
    expect(maxed).toMatchObject({ zoneBonus: 0.15, reelSpeed: 1.4, lineGraceSec: 2.5, biteWaitScale: 0.66, sizeBias: 1 });
  });

  it('next gear cost stops at the top tier', () => {
    expect(nextGearCost('rod', 0)).toBe(ECONOMY.gearTierCosts[1]);
    expect(maxGearTier('rod')).toBe(ECONOMY.gearTierCosts.length - 1);
    expect(nextGearCost('rod', maxGearTier('rod'))).toBeUndefined();
    const shortReel = resolveEconomy({ gearEffects: { reel: [1, 1.5] } });
    expect(maxGearTier('reel', shortReel)).toBe(1);
    expect(nextGearCost('reel', 1, shortReel)).toBeUndefined();
  });

  it('season tiers cap at the pass length', () => {
    expect(seasonTierForXp(0)).toBe(0);
    expect(seasonTierForXp(250)).toBe(2);
    expect(seasonTierForXp(1e9)).toBe(ECONOMY.seasonPassTiers);
  });

  it('Today\'s Lake gives 5 attempts', () => {
    expect(ECONOMY.todaysLakeAttempts).toBe(5);
  });
});

describe('resolveEconomy (remote overrides)', () => {
  it('returns the bundled numbers with no overrides', () => {
    expect(resolveEconomy()).toEqual(ECONOMY);
    expect(resolveEconomy('garbage')).toEqual(ECONOMY);
  });

  it('applies valid overrides and ignores invalid ones', () => {
    const e = resolveEconomy({
      catchXp: 20,
      sellCoinsPerLb: -1,
      todaysLakeAttempts: 'many',
      unknownKey: 5,
      rarityMultiplier: { rare: 4, legendary: Number.NaN },
      gearTierCosts: [0, 300, 100],
    });
    expect(e.catchXp).toBe(20);
    expect(e.sellCoinsPerLb).toBe(ECONOMY.sellCoinsPerLb);
    expect(e.todaysLakeAttempts).toBe(5);
    expect(e).not.toHaveProperty('unknownKey');
    expect(e.rarityMultiplier.rare).toBe(4);
    expect(e.rarityMultiplier.legendary).toBe(ECONOMY.rarityMultiplier.legendary);
    expect(e.gearTierCosts).toEqual([0, 100, 300]);

    const g = resolveEconomy({ gearEffects: { rod: [0, 0.5], reel: [1, 0], line: 'long', boat: [] } });
    expect(g.gearEffects.rod).toEqual([0, 0.5]);
    expect(g.gearEffects.reel).toEqual(ECONOMY.gearEffects.reel); // a 0 reel speed is rejected
    expect(g.gearEffects.line).toEqual(ECONOMY.gearEffects.line);
    expect(g.gearEffects.boat).toEqual(ECONOMY.gearEffects.boat);
  });

  it('ignores values that would break progression', () => {
    const broken = { xpCurveBase: 0, seasonXpPerTier: 0, xpCurveExponent: 0, maxLevel: 0, gearTierCosts: [100, 200] };
    const e = resolveEconomy(broken);
    expect(e).toEqual(ECONOMY);
    expect(seasonTierForXp(0, e)).toBe(0);
    expect(xpForLevel(1, e)).toBe(0);
    expect(levelForXp(ECONOMY.catchXp, e)).toBe(1);

    expect(resolveEconomy({ xpCurveExponent: 0.5 }).xpCurveExponent).toBe(ECONOMY.xpCurveExponent);
    expect(resolveEconomy({ maxLevel: 12.5 }).maxLevel).toBe(ECONOMY.maxLevel);
    expect(resolveEconomy({ collectionCapacity: 0 }).collectionCapacity).toBe(ECONOMY.collectionCapacity);
    expect(resolveEconomy({ collectionCapacity: 99 }).collectionCapacity).toBe(ECONOMY.collectionCapacity);
    expect(resolveEconomy({ collectionCapacity: 250.5 }).collectionCapacity).toBe(ECONOMY.collectionCapacity);
    expect(resolveEconomy({ collectionCapacity: 1000 }).collectionCapacity).toBe(1000);
    expect(resolveEconomy({ gearTierCosts: [300, 0, 100] }).gearTierCosts).toEqual([0, 100, 300]);

    // The boundaries are still allowed.
    const edge = resolveEconomy({ xpCurveExponent: 1, maxLevel: 1, xpCurveBase: 0.5, seasonXpPerTier: 1 });
    expect(edge).toMatchObject({ xpCurveExponent: 1, maxLevel: 1, xpCurveBase: 0.5, seasonXpPerTier: 1 });
  });

  it('never mutates the bundled defaults', () => {
    const e = resolveEconomy({ rarityMultiplier: { common: 9 } });
    e.gearTierCosts.push(1);
    e.gearEffects.rod.push(1);
    expect(ECONOMY.gearEffects.rod).toHaveLength(6);
    expect(ECONOMY.rarityMultiplier.common).toBe(1);
    expect(ECONOMY.gearTierCosts).toHaveLength(6);
  });

  it('a steeper remote curve changes levels consistently', () => {
    const e = resolveEconomy({ xpCurveBase: 200 });
    expect(xpForLevel(2, e)).toBe(200);
    expect(levelForXp(199, e)).toBe(1);
  });
});
