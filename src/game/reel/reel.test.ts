import {
  DEFAULT_FIGHT_PROFILE,
  FIGHT_LIMITS,
  FIGHT_PROFILES,
  fightProfileFor,
  maxRunPull,
  REEL,
  resolveFightProfiles,
  type FightProfile,
} from '../../config/fight';
import { SPECIES } from '../fish';
import {
  initialReelState,
  phaseAt,
  setupFight,
  stepReel,
  zoneOf,
  type FightFish,
  type FightSetup,
  type ReelGear,
  type ReelState,
} from './reel';

/** Tier-0 and maxed gear, matching `gearStats()` in src/config/economy.ts. */
const GEAR_0: ReelGear = { zoneBonus: 0, reelSpeed: 1, lineGraceSec: 1.5 };
const GEAR_MAX: ReelGear = { zoneBonus: 0.15, reelSpeed: 1.4, lineGraceSec: 2.5 };
const SEEDS = Array.from({ length: 120 }, (_, i) => i + 1);

type Policy = (s: ReelState) => boolean;

/**
 * A player who reacts `reactSec` late: holds while the tension looks below the middle of the zone.
 * `anticipate` also lets go when the fish warns of a run, as the HUD shake and buzz invite.
 */
function player(reactSec: number, anticipate: boolean, fps: number): Policy {
  const seen: ReelState[] = [];
  const lag = Math.round(reactSec * fps);
  return (s) => {
    seen.push(s);
    const v = seen[Math.max(0, seen.length - 1 - lag)] as ReelState;
    if (anticipate && v.phase !== 'calm') return v.tension < v.zoneLo + 0.03;
    return v.tension < (v.zoneLo + v.zoneHi) / 2;
  };
}

function play(setup: FightSetup, policy: Policy, fps = 60, maxSec = 90): ReelState {
  let s = initialReelState(setup);
  while (s.outcome === 'fighting' && s.t < maxSec) s = stepReel(setup, s, policy(s), 1 / fps);
  return s;
}

const fish = (seed: number, speciesId: string, sizeQuantile = 0.5): FightFish => ({ seed, speciesId, sizeQuantile });

function landRate(speciesId: string, q: number, gear: ReelGear, mk: () => Policy, profiles?: Record<string, FightProfile>) {
  const times: number[] = [];
  for (const seed of SEEDS) {
    const end = play(setupFight(fish(seed, speciesId, q), gear, { profiles }), mk());
    if (end.outcome === 'landed') times.push(end.t);
  }
  times.sort((a, b) => a - b);
  return { rate: times.length / SEEDS.length, medianSec: times[Math.floor(times.length / 2)] ?? Infinity };
}

describe('fight profiles', () => {
  it('has a profile for every species, inside the limits', () => {
    for (const id of Object.keys(SPECIES)) expect(FIGHT_PROFILES[id]).toBeDefined();
    for (const p of Object.values(FIGHT_PROFILES)) {
      for (const [field, [min, max]] of Object.entries(FIGHT_LIMITS)) {
        const v = p[field as keyof FightProfile];
        expect(v).toBeGreaterThanOrEqual(min);
        expect(v).toBeLessThanOrEqual(max);
      }
      expect(p.pull).toBeLessThan(REEL.fallPerSec);
      expect(p.runPull).toBeLessThanOrEqual(maxRunPull(p.pull));
    }
  });

  it('falls back to the default profile for an unknown species', () => {
    expect(fightProfileFor('future_species')).toBe(DEFAULT_FIGHT_PROFILE);
    expect(fightProfileFor('__proto__')).toBe(DEFAULT_FIGHT_PROFILE);
  });

  it('applies valid remote overrides and ignores the rest', () => {
    expect(resolveFightProfiles('garbage')).toEqual(FIGHT_PROFILES);
    const p = resolveFightProfiles({
      bluegill: { landSec: 9, pull: 5, runSec: -1, zoneDrift: 'big' },
      new_pike: { runPull: 0.4 },
      channel_catfish: [1, 2],
    });
    expect(p.bluegill).toEqual({ ...FIGHT_PROFILES.bluegill, landSec: 9 });
    expect(p.new_pike).toEqual({ ...DEFAULT_FIGHT_PROFILE, runPull: 0.4 });
    expect(p.channel_catfish).toEqual(FIGHT_PROFILES.channel_catfish);
    // The bundled profiles are untouched.
    expect(FIGHT_PROFILES.bluegill?.landSec).toBe(6);
  });

  it('caps a run so that, with the steady pull, it never beats letting go', () => {
    const p = resolveFightProfiles({ heavy: { pull: FIGHT_LIMITS.pull[1], runPull: FIGHT_LIMITS.runPull[1] } });
    expect(p.heavy?.runPull).toBeCloseTo(maxRunPull(FIGHT_LIMITS.pull[1]), 9);
    expect(p.heavy?.runPull).toBeLessThan(FIGHT_LIMITS.runPull[1]);
  });

  it('treats prototype keys as data, never as the map itself', () => {
    const viaJson = resolveFightProfiles(JSON.parse('{"__proto__":{"landSec":9},"bluegill":{"landSec":8}}'));
    expect(Object.getPrototypeOf(viaJson)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(viaJson, 'landSec')).toBe(false);
    expect(viaJson.bluegill?.landSec).toBe(8);
    const ctor = resolveFightProfiles({ constructor: { landSec: 3 }, toString: { pull: 0.1 } });
    expect(ctor.constructor).toEqual({ ...DEFAULT_FIGHT_PROFILE, landSec: 3 });
    expect(fightProfileFor('toString', ctor)).toEqual({ ...DEFAULT_FIGHT_PROFILE, pull: 0.1 });
    const setup = setupFight(fish(1, 'constructor'), GEAR_0, { profiles: ctor });
    expect(Number.isFinite(setup.pull) && setup.runs.length > 0).toBe(true);
  });
});

describe('setupFight', () => {
  it('is deterministic from the fish seed', () => {
    const a = setupFight(fish(42, 'largemouth_bass'), GEAR_0);
    expect(setupFight(fish(42, 'largemouth_bass'), GEAR_0)).toEqual(a);
    expect(setupFight(fish(43, 'largemouth_bass'), GEAR_0).runs).not.toEqual(a.runs);
  });

  it('schedules runs between the grace start and the tired point, warned ahead', () => {
    for (const id of Object.keys(FIGHT_PROFILES)) {
      const setup = setupFight(fish(7, id), GEAR_0);
      expect(setup.runs.length).toBeGreaterThan(0);
      for (const r of setup.runs) {
        expect(r.startSec).toBeGreaterThanOrEqual(REEL.firstRunAfterSec);
        expect(r.startSec).toBeLessThan(REEL.tiredAfterSec);
        expect(r.endSec).toBeGreaterThan(r.startSec);
        expect(phaseAt(setup, r.startSec - REEL.runWarningSec / 2)).toBe('warning');
        expect(phaseAt(setup, r.startSec)).toBe('run');
      }
      expect(phaseAt(setup, REEL.tiredAfterSec + 5)).toBe('calm');
    }
  });

  it('makes bigger fish pull harder and take longer, and gear helps', () => {
    const small = setupFight(fish(1, 'rainbow_trout', 0.05), GEAR_0);
    const big = setupFight(fish(1, 'rainbow_trout', 0.99), GEAR_0);
    expect(big.pull).toBeGreaterThan(small.pull);
    expect(big.reelRate).toBeLessThan(small.reelRate);
    const geared = setupFight(fish(1, 'rainbow_trout', 0.99), GEAR_MAX);
    expect(geared.zoneHalfWidth).toBeGreaterThan(big.zoneHalfWidth);
    expect(geared.reelRate).toBeGreaterThan(big.reelRate);
    expect(geared.graceSec).toBeGreaterThan(big.graceSec);
  });

  it('survives broken inputs', () => {
    const setup = setupFight({ seed: Number.NaN, speciesId: 'nope', sizeQuantile: Number.NaN }, { zoneBonus: -1, reelSpeed: 0, lineGraceSec: Number.NaN });
    expect(Number.isFinite(setup.reelRate) && setup.reelRate > 0).toBe(true);
    expect(setup.graceSec).toBeGreaterThan(0);
    expect(setup.zoneHalfWidth).toBe(REEL.zoneHalfWidth);
  });
});

describe('stepReel', () => {
  it('starts in the zone and labels the tension slack, good or tight', () => {
    const setup = setupFight(fish(3, 'bluegill'), GEAR_0);
    const s = initialReelState(setup);
    expect(s).toMatchObject({ zone: 'good', outcome: 'fighting', progress: 0, t: 0 });
    const zone = { lo: 0.4, hi: 0.7 };
    expect([zoneOf(0.39, zone), zoneOf(0.4, zone), zoneOf(0.7, zone), zoneOf(0.71, zone)]).toEqual(['slack', 'good', 'good', 'tight']);
  });

  it('plays the same at 30, 60 and 120 fps', () => {
    // Hold for 0.4 s, let go for 0.4 s: frame-aligned at every rate, so only integration differs.
    const holdPattern: Policy = (s) => Math.floor(s.t / 0.4 + 1e-6) % 2 === 0;
    const setup = setupFight(fish(11, 'yellow_perch'), GEAR_0);
    const at = (fps: number) => {
      let s = initialReelState(setup);
      for (let i = 0; i < fps * 3; i++) s = stepReel(setup, s, holdPattern(s), 1 / fps);
      return s;
    };
    const [a, b, c] = [at(30), at(60), at(120)];
    for (const k of ['t', 'tension', 'progress', 'outSec'] as const) {
      expect(b[k]).toBeCloseTo(a[k], 6);
      expect(c[k]).toBeCloseTo(a[k], 6);
    }
  });

  it('caps a long frame, so a stall or coming back from the background is not a lost fish', () => {
    const setup = setupFight(fish(5, 'bluegill'), GEAR_0);
    const s = stepReel(setup, initialReelState(setup), false, 5);
    expect(s.t).toBeCloseTo(REEL.maxFrameSec, 9);
    expect(s.outcome).toBe('fighting');
    expect(stepReel(setup, s, false, Number.NaN)).toEqual(s);
  });

  it('loses the fish if the player does nothing, or never lets go', () => {
    for (const id of Object.keys(FIGHT_PROFILES)) {
      const setup = setupFight(fish(2, id), GEAR_0);
      const idle = play(setup, () => false);
      const hold = play(setup, () => true);
      expect(idle.outcome).toBe('escaped');
      expect(hold.outcome).toBe('escaped');
      expect(idle.t).toBeLessThan(4);
      expect(hold.t).toBeLessThan(4);
    }
  });

  it('does not change a finished fight', () => {
    const setup = setupFight(fish(2, 'bluegill'), GEAR_0);
    const end = play(setup, () => false);
    expect(stepReel(setup, end, true, 1 / 60)).toBe(end);
  });
});

describe('short and forgiving (spec §3), with players who react late', () => {
  it('an attentive player (0.2 s) lands nearly every fish of every species and size at tier-0 gear', () => {
    for (const id of Object.keys(FIGHT_PROFILES)) {
      for (const q of [0.1, 0.5, 0.95]) {
        const { rate, medianSec } = landRate(id, q, GEAR_0, () => player(0.2, true, 60));
        expect({ id, q, ok: rate >= 0.97 }).toEqual({ id, q, ok: true });
        // Short: even a trophy-size catfish is in within about 16 s.
        expect(medianSec).toBeLessThan(17);
      }
    }
  });

  it('a casual player (0.25 s, ignores warnings) lands typical fish; big catfish need gear', () => {
    const casual = () => player(0.25, false, 60);
    for (const id of Object.keys(FIGHT_PROFILES)) {
      expect({ id, rate: landRate(id, 0.5, GEAR_0, casual).rate >= 0.9 }).toEqual({ id, rate: true });
    }
    const bare = landRate('channel_catfish', 0.95, GEAR_0, casual).rate;
    const geared = landRate('channel_catfish', 0.95, GEAR_MAX, casual).rate;
    expect(bare).toBeLessThan(0.8);
    expect(geared).toBeGreaterThan(0.95);
  });

  it('typical fights take 6-15 s for an attentive player', () => {
    const median = (id: string) => landRate(id, 0.5, GEAR_0, () => player(0.2, true, 60)).medianSec;
    expect(median('bluegill')).toBeGreaterThan(5);
    expect(median('bluegill')).toBeLessThan(9);
    expect(median('channel_catfish')).toBeLessThan(15);
  });

  it('the hardest profile a remote payload can set is still winnable', () => {
    const hardest: FightProfile = {
      pull: FIGHT_LIMITS.pull[1],
      runEverySec: FIGHT_LIMITS.runEverySec[0],
      runPull: FIGHT_LIMITS.runPull[1],
      runSec: FIGHT_LIMITS.runSec[1],
      runStrip: FIGHT_LIMITS.runStrip[1],
      landSec: FIGHT_LIMITS.landSec[1],
      zoneDrift: FIGHT_LIMITS.zoneDrift[1],
    };
    const profiles = resolveFightProfiles({ boss: hardest });
    expect(profiles.boss).toEqual({ ...hardest, runPull: maxRunPull(hardest.pull) });
    // Played at the median and at the very biggest size (the daily trophy draws from the top 10%).
    for (const q of [0.5, 1]) {
      const { rate, medianSec } = landRate('boss', q, GEAR_0, () => player(0.2, true, 60), profiles);
      expect({ q, rate: rate >= 0.9, short: medianSec < 20 }).toEqual({ q, rate: true, short: true });
    }
  });
});

describe('the tutorial catch (assist)', () => {
  // The tutorial catch is a trophy-quality fish (top 10% of the size curve), of any species.
  it('can never escape, and lands within maxIdleSec whatever the player does', () => {
    for (const id of Object.keys(FIGHT_PROFILES)) {
      for (const q of [0.9, 1]) {
        for (const mk of [() => () => false, () => () => true, () => player(0.35, false, 60)] as (() => Policy)[]) {
          const end = play(setupFight(fish(1, id, q), GEAR_0, { assist: true }), mk(), 60, 60);
          expect(end.outcome).toBe('landed');
          expect(end.t).toBeLessThanOrEqual(REEL.assist.maxIdleSec + 0.05);
        }
      }
    }
  });

  it('is quick when played', () => {
    for (const id of Object.keys(FIGHT_PROFILES)) {
      const end = play(setupFight(fish(1, id, 0.95), GEAR_0, { assist: true }), player(0.25, false, 60));
      expect({ id, quick: end.t < 12 }).toEqual({ id, quick: true });
    }
    expect(play(setupFight(fish(1, 'bluegill', 0.95), GEAR_0, { assist: true }), player(0.25, false, 60)).t).toBeLessThan(7);
  });
});
