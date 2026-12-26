import { FISHING } from '../../config/fishing';
import { SPECIES } from '../fish';
import {
  castLine,
  castTargetFor,
  forceBite,
  hook,
  initialFishingState,
  nextCast,
  reelIn,
  tickFishing,
  type FishingContext,
  type FishingCue,
  type FishingState,
} from './fishing';

const GEAR = { zoneBonus: 0, reelSpeed: 1, lineGraceSec: 1.5, biteWaitScale: 1, sizeBias: 1 };
const ctx = (over: Partial<FishingContext> = {}): FishingContext => ({ sessionSeed: 7, gear: GEAR, tutorial: false, ...over });
const FULL = { dx: 0, dy: -FISHING.cast.fullSwipeDp };

/** Ticks at 60 fps until `until` says stop (or `maxSec`), collecting cues. */
function run(state: FishingState, c: FishingContext, until: (s: FishingState) => boolean, holding: (s: FishingState) => boolean = () => false, maxSec = 60) {
  const cues: FishingCue[] = [];
  let s = state;
  for (let i = 0; i < maxSec * 60 && !until(s); i++) {
    const step = tickFishing(s, 1 / 60, holding(s), c);
    s = step.state;
    cues.push(...step.cues);
  }
  return { state: s, cues };
}

/** Holds while the tension is below the middle of the zone: an attentive player with no lag. */
const steady = (s: FishingState) => s.phase === 'fighting' && s.reel.tension < (s.reel.zoneLo + s.reel.zoneHi) / 2;

describe('castTargetFor', () => {
  it('ignores short or downward swipes', () => {
    expect(castTargetFor({ dx: 0, dy: -(FISHING.cast.minSwipeDp - 1) })).toBeNull();
    expect(castTargetFor({ dx: 0, dy: 200 })).toBeNull();
    expect(castTargetFor({ dx: Number.NaN, dy: Number.NaN })).toBeNull();
  });

  it('maps swipe length to power and distance, and sideways drag to a clamped aim', () => {
    const weak = castTargetFor({ dx: 0, dy: -FISHING.cast.minSwipeDp });
    const full = castTargetFor({ dx: 0, dy: -FISHING.cast.fullSwipeDp * 2 });
    expect(weak).toMatchObject({ power: 0, aimRad: 0, distanceM: FISHING.cast.minDistanceM });
    expect(full).toMatchObject({ power: 1, distanceM: FISHING.cast.maxDistanceM });
    expect(castTargetFor({ dx: 60, dy: -150 })?.aimRad).toBeGreaterThan(0);
    expect(castTargetFor({ dx: -500, dy: -50 })?.aimRad).toBe(-FISHING.cast.maxAimRad);
  });
});

describe('the fishing loop', () => {
  it('casts, splashes, waits, bites, hooks, fights and lands', () => {
    const c = ctx();
    const cast = castLine(initialFishingState(), FULL);
    expect(cast.cues).toEqual(['cast']);
    expect(cast.state.phase).toBe('casting');
    const toBite = run(cast.state, c, (s) => s.phase === 'bite');
    expect(toBite.cues).toEqual(['splash', 'bite']);
    const hooked = hook(toBite.state, c);
    expect(hooked.cues).toEqual(['hooked']);
    const end = run(hooked.state, c, (s) => s.phase === 'landed' || s.phase === 'escaped', steady);
    expect(end.state.phase).toBe('landed');
    expect(end.cues[end.cues.length - 1]).toBe('landed');
    if (end.state.phase === 'landed') expect(end.state.fightSec).toBeGreaterThan(3);
    expect(nextCast(end.state)).toEqual(initialFishingState(1));
  });

  it('only casts from idle, and only for a real swipe', () => {
    expect(castLine(initialFishingState(), { dx: 0, dy: -10 }).state.phase).toBe('idle');
    const casting = castLine(initialFishingState(), FULL).state;
    expect(castLine(casting, FULL)).toEqual({ state: casting, cues: [] });
  });

  it('waits a seeded time scaled by the lure, then bites', () => {
    const waitFor = (sessionSeed: number, biteWaitScale = 1) => {
      const c = ctx({ sessionSeed, gear: { ...GEAR, biteWaitScale } });
      const splashed = run(castLine(initialFishingState(), FULL).state, c, (s) => s.phase === 'waiting').state;
      return splashed.phase === 'waiting' ? splashed.biteAtSec : NaN;
    };
    for (let seed = 1; seed <= 50; seed++) {
      const w = waitFor(seed);
      expect(w).toBeGreaterThanOrEqual(FISHING.bite.minWaitSec);
      expect(w).toBeLessThan(FISHING.bite.maxWaitSec);
      expect(waitFor(seed, 0.66)).toBeCloseTo(w * 0.66, 9);
      expect(waitFor(seed)).toBe(w);
    }
  });

  it('is deterministic per session seed and cast, and casts differ', () => {
    const fishOf = (sessionSeed: number, castIndex: number) => {
      const s = run(castLine(initialFishingState(castIndex), FULL).state, ctx({ sessionSeed }), (x) => x.phase === 'bite').state;
      return s.phase === 'bite' ? s.fish : null;
    };
    expect(fishOf(3, 0)).toEqual(fishOf(3, 0));
    expect(fishOf(3, 1)?.seed).not.toBe(fishOf(3, 0)?.seed);
    expect(fishOf(4, 0)?.seed).not.toBe(fishOf(3, 0)?.seed);
  });

  it('picks species by abundance', () => {
    const counts: Record<string, number> = {};
    for (let i = 0; i < 1500; i++) {
      const s = run(castLine(initialFishingState(i), FULL).state, ctx(), (x) => x.phase === 'waiting').state;
      const bite = forceBite(s, ctx());
      if (bite?.state.phase === 'bite') counts[bite.state.fish.speciesId] = (counts[bite.state.fish.speciesId] ?? 0) + 1;
    }
    const total = Object.values(SPECIES).reduce((a, t) => a + t.abundance, 0);
    for (const t of Object.values(SPECIES)) expect(Math.abs((counts[t.id] ?? 0) / 1500 - t.abundance / total)).toBeLessThan(0.04);
  });

  it('misses the fish if the player taps too late, and ignores early taps', () => {
    const c = ctx();
    const waiting = run(castLine(initialFishingState(), FULL).state, c, (s) => s.phase === 'waiting').state;
    expect(hook(waiting, c).state).toBe(waiting);
    const bite = run(waiting, c, (s) => s.phase === 'bite').state;
    const late = run(bite, c, (s) => s.phase !== 'bite');
    expect(late.state.phase).toBe('missed');
    expect(late.cues).toEqual(['missed']);
    // The window is the design's 900 ms.
    if (bite.phase === 'bite') expect(bite.windowSec).toBe(0.9);
  });

  it('loses the fish if the player never reels', () => {
    const c = ctx();
    const bite = run(castLine(initialFishingState(), FULL).state, c, (s) => s.phase === 'bite').state;
    const end = run(hook(bite, c).state, c, (s) => s.phase === 'escaped' || s.phase === 'landed');
    expect(end.state.phase).toBe('escaped');
    expect(end.cues).toContain('escaped');
  });

  it('warns before each run so the UI can shake and buzz', () => {
    const c = ctx({ sessionSeed: 11 });
    const bite = run(castLine(initialFishingState(), FULL).state, c, (s) => s.phase === 'bite').state;
    const end = run(hook(bite, c).state, c, (s) => s.phase !== 'fighting', steady);
    expect(end.cues.filter((x) => x === 'run_warning').length).toBeGreaterThan(0);
  });

  it('can be reeled in before a bite', () => {
    const casting = castLine(initialFishingState(2), FULL).state;
    expect(reelIn(casting)).toEqual({ state: initialFishingState(3), cues: ['reeled_in'] });
    const idle = initialFishingState();
    expect(reelIn(idle).state).toBe(idle);
  });

  it('caps long frames so a stall never skips the whole bite window', () => {
    const c = ctx();
    const bite = run(castLine(initialFishingState(), FULL).state, c, (s) => s.phase === 'bite').state;
    const after = tickFishing(bite, 5, false, c).state;
    expect(after.phase).toBe('bite');
  });
});

describe('force bite (debug bridge)', () => {
  it('bites now while waiting, at the splash while casting, and not at all from idle', () => {
    const c = ctx();
    expect(forceBite(initialFishingState(), c)).toBeNull();
    const casting = castLine(initialFishingState(), FULL).state;
    const forced = forceBite(casting, c);
    expect(forced?.state.phase).toBe('casting');
    const landed = run(forced?.state as FishingState, c, (s) => s.phase === 'bite');
    expect(landed.cues).toEqual(['splash', 'bite']);
    const waiting = run(castLine(initialFishingState(), FULL).state, c, (s) => s.phase === 'waiting').state;
    expect(forceBite(waiting, c)?.cues).toEqual(['bite']);
  });
});

describe('the tutorial cast (first session)', () => {
  const c = ctx({ tutorial: true });

  it('bites fast, gives 2 s to hook, and comes back if the window is missed', () => {
    const toBite = run(castLine(initialFishingState(), { dx: 0, dy: -120 }).state, c, (s) => s.phase === 'bite');
    const bite = toBite.state;
    expect(bite.phase === 'bite' && bite.windowSec).toBe(2);
    const missed = run(bite, c, (s) => s.phase !== 'bite');
    expect(missed.state.phase).toBe('waiting');
    expect(missed.cues).toEqual([]);
    const again = run(missed.state, c, (s) => s.phase === 'bite');
    expect(again.state.phase === 'bite' && again.state.fish).toEqual(bite.phase === 'bite' && bite.fish);
  });

  it('is a trophy-quality fish that lands whatever the player does, well inside the first-session budget', () => {
    for (const holding of [() => false, () => true, steady]) {
      let t = FISHING.cast.minFlightSec + FISHING.tutorial.biteAfterSec;
      const cast = castLine(initialFishingState(), { dx: 0, dy: -120 });
      const bite = run(cast.state, c, (s) => s.phase === 'bite');
      const b = bite.state;
      expect(b.phase).toBe('bite');
      if (b.phase !== 'bite') return;
      expect(b.fish.speciesId).toBe(FISHING.tutorial.speciesId);
      expect(b.fish.sizeQuantile).toBeGreaterThanOrEqual(0.9);
      const end = run(hook(b, c).state, c, (s) => s.phase === 'landed' || s.phase === 'escaped', holding);
      expect(end.state.phase).toBe('landed');
      if (end.state.phase === 'landed') t += end.state.fightSec;
      // Flight + 2.5 s bite + fight (+ up to 2 s to hook): far inside spec §3's 2-minute first reward.
      expect(t).toBeLessThan(25);
    }
  });
});
