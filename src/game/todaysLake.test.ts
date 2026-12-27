import { ECONOMY, gearStats } from '../config/economy';
import { FISHING } from '../config/fishing';
import { SEASON_1 } from '../config/season1';
import { generateFish, lakeProfile, percentileInLake } from './fish';
import { castLine, initialFishingState, tickFishing, type FishingContext, type FishingState } from './fishing';
import { dateKeyUtc } from './rng';
import {
  attemptFor,
  bestScore,
  castSpot,
  dailyCastRoll,
  isTodaysTrophy,
  msUntilUtcMidnight,
  resetCountdown,
  SPOT_COUNT,
  todaysLake,
  todaysLakeGear,
  weightTenths,
} from './todaysLake';

const DAY = '20270118';

describe("Today's Lake: the same day for every player", () => {
  it('the same UTC date gives the same lake, weather, trophy fish and hot spot', () => {
    const a = todaysLake(DAY);
    const b = todaysLake(DAY, [...SEASON_1.speciesIds]);
    expect(a).toEqual(b);
    expect(a.levelId).toBe('lake_20270118');
    expect(a.number).toBe(18);
    expect(a.trophy).toEqual(generateFish(a.trophySeed, a.trophySpeciesId, { quality: 'trophy', sizeBias: a.sizeBias }));
    expect(a.sizeBias).toBe(lakeProfile(a.levelId).sizeBias);
  });

  it('golden values: Hermes on the phone and V8 in CI agree on the day', () => {
    // Pins what a date produces. A change here means players on different builds would get different days.
    const lake = todaysLake(DAY);
    expect({ species: lake.trophySpeciesId, weightLb: lake.trophy.weightLb, hotSpot: lake.hotSpot, sizeBias: lake.sizeBias, weather: lake.weather }).toEqual({
      species: 'channel_catfish',
      weightLb: 8.02,
      hotSpot: 1,
      sizeBias: 0.97,
      weather: 'overcast',
    });
    const roll = dailyCastRoll(lake, 0, 4);
    expect({ species: roll.fish.speciesId, weightLb: roll.fish.weightLb, isTrophy: roll.isTrophy }).toEqual({
      species: 'largemouth_bass',
      weightLb: 2.91,
      isTrophy: false,
    });
  });

  it('different dates give different lakes', () => {
    const lakes = ['20270118', '20270119', '20270120', '20270121', '20270122'].map((d) => todaysLake(d));
    expect(new Set(lakes.map((l) => l.trophySeed)).size).toBe(lakes.length);
    expect(new Set(lakes.map((l) => l.levelId)).size).toBe(lakes.length);
  });

  it('the trophy is a top-of-the-curve fish: bigger than most of the lake', () => {
    for (const d of ['20270101', '20270118', '20270205', '20270314']) {
      const lake = todaysLake(d);
      expect(lake.trophy.sizeQuantile).toBeGreaterThanOrEqual(0.9);
      expect(percentileInLake(lake.trophy.weightLb, lake.levelId, { speciesId: lake.trophySpeciesId })).toBeGreaterThanOrEqual(85);
    }
  });

  it('an unknown species pool falls back to Season 1', () => {
    expect(SEASON_1.speciesIds).toContain(todaysLake(DAY, ['not_a_fish']).trophySpeciesId);
  });
});

describe("Today's Lake: casts", () => {
  const lake = todaysLake(DAY);

  it('maps a cast to one of 9 spots by aim and power', () => {
    const max = FISHING.cast.maxAimRad;
    expect(castSpot({ aimRad: -max, power: 0 })).toBe(0);
    expect(castSpot({ aimRad: 0, power: 0 })).toBe(1);
    expect(castSpot({ aimRad: max, power: 0 })).toBe(2);
    expect(castSpot({ aimRad: 0, power: 0.5 })).toBe(4);
    expect(castSpot({ aimRad: max, power: 1 })).toBe(8);
    expect(castSpot({ aimRad: Number.NaN, power: Number.NaN })).toBe(1);
  });

  it('the same attempt into the same spot always gives the same fish', () => {
    for (let attempt = 0; attempt < ECONOMY.todaysLakeAttempts; attempt++) {
      for (let spot = 0; spot < SPOT_COUNT; spot++) {
        expect(dailyCastRoll(todaysLake(DAY), attempt, spot)).toEqual(dailyCastRoll(lake, attempt, spot));
      }
    }
  });

  it('the trophy bites at the seeded rate, more often at the hot spot', () => {
    let hot = 0;
    let cold = 0;
    let coldCasts = 0;
    const days = 400;
    for (let i = 0; i < days; i++) {
      const l = todaysLake(dateKeyUtc(new Date(Date.UTC(2027, 0, 1 + i))));
      for (let spot = 0; spot < SPOT_COUNT; spot++) {
        const roll = dailyCastRoll(l, i % 5, spot);
        expect(roll.isTrophy).toBe(isTodaysTrophy(l, roll.fish));
        if (spot === l.hotSpot) hot += roll.isTrophy ? 1 : 0;
        else {
          coldCasts += 1;
          cold += roll.isTrophy ? 1 : 0;
        }
      }
    }
    expect(hot / days).toBeGreaterThan(ECONOMY.todaysLakeHotSpotChance - 0.08);
    expect(hot / days).toBeLessThan(ECONOMY.todaysLakeHotSpotChance + 0.08);
    expect(cold / coldCasts).toBeGreaterThan(ECONOMY.todaysLakeTrophyChance - 0.03);
    expect(cold / coldCasts).toBeLessThan(ECONOMY.todaysLakeTrophyChance + 0.03);
  });

  it("catches use the lake's size bias, so their percentile ranks stay centred", () => {
    let sum = 0;
    let n = 0;
    for (let attempt = 0; attempt < 40; attempt++) {
      for (let spot = 0; spot < SPOT_COUNT; spot++) {
        const roll = dailyCastRoll(lake, attempt, spot);
        if (roll.isTrophy) continue;
        sum += percentileInLake(roll.fish.weightLb, lake.levelId);
        n += 1;
      }
    }
    expect(sum / n).toBeGreaterThan(44);
    expect(sum / n).toBeLessThan(56);
  });

  it('gear is evened out: every player fishes the same mid tier, and the boat adds no size', () => {
    const t = ECONOMY.todaysLakeGearTier;
    const gear = todaysLakeGear();
    expect(gear).toEqual({ ...gearStats({ rod: t, reel: t, line: t, lure: t, boat: 0 }), sizeBias: 1 });
  });

  it("in the fishing loop, a player's own gear and session seed never change what bites", () => {
    const castAt = (ctx: FishingContext) => {
      let s: FishingState = castLine(initialFishingState(ctx.sessionSeed % 7), { dx: 30, dy: -200 }).state;
      for (let i = 0; i < 60 * 30 && s.phase !== 'bite'; i++) s = tickFishing(s, 1 / 60, false, ctx).state;
      return s.phase === 'bite' ? s.fish : null;
    };
    const daily = { lake, attempt: 2 };
    const a = castAt({ sessionSeed: 1, gear: todaysLakeGear(), tutorial: false, daily });
    const b = castAt({ sessionSeed: 99, gear: todaysLakeGear(), tutorial: false, daily });
    expect(a).not.toBeNull();
    expect(a).toEqual(b);
    expect(a).toEqual(dailyCastRoll(lake, 2, castSpot({ aimRad: Math.atan2(30, 200), power: (200 - FISHING.cast.minSwipeDp) / (FISHING.cast.fullSwipeDp - FISHING.cast.minSwipeDp) })).fish);
  });
});

describe("Today's Lake: results and the reset", () => {
  const lake = todaysLake(DAY);

  it('scores attempts in tenths of a lb, and the day by its best weight', () => {
    expect(weightTenths(4.24)).toBe(42);
    expect(weightTenths(Number.NaN)).toBe(0);
    expect(attemptFor(lake, null)).toEqual({ result: 'miss', weightTenthsLb: 0 });
    expect(attemptFor(lake, lake.trophy)).toEqual({ result: 'trophy', weightTenthsLb: weightTenths(lake.trophy.weightLb) });
    const other = dailyCastRoll(lake, 0, 4).fish;
    expect(attemptFor(lake, other).result).toBe('catch');
    expect(bestScore([])).toBe(0);
    expect(
      bestScore([
        { result: 'catch', weightTenthsLb: 31 },
        { result: 'miss', weightTenthsLb: 0 },
        { result: 'trophy', weightTenthsLb: 80 },
      ]),
    ).toBe(80);
  });

  it('resets at UTC midnight, whatever the local time zone', () => {
    expect(msUntilUtcMidnight(Date.parse('2027-01-18T23:59:00Z'))).toBe(60_000);
    expect(msUntilUtcMidnight(Date.parse('2027-01-18T00:00:00Z'))).toBe(86_400_000);
    expect(resetCountdown(Date.parse('2027-01-18T17:18:00Z'))).toBe('6h 42m');
    expect(resetCountdown(Date.parse('2027-01-18T23:30:00Z'))).toBe('30m');
    expect(resetCountdown(Date.parse('2027-01-18T23:59:59Z'))).toBe('1m');
  });
});
