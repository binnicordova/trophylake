// The fishing loop (spec §3): cast → wait → bite → hook → fight → landed, escaped or missed.
//
// Pure: the UI owns gestures, haptics and rendering, and drives this with `castLine`, `hook`,
// `forceBite`, `reelIn` and `tickFishing` (every frame, with whether the reel button is held).
// Each call returns the next state and the cues the UI should play (a splash, the bite buzz, a run
// warning...). Per-frame state belongs in a ref, not the store (spec §9). On a 'landed' cue the UI
// hands the fish to `gameStore.landCatch`, which keeps it until the player picks Keep, Release or
// Sell, so killing the app on the result screen never loses it.
//
// Deterministic: the fish, the bite wait and the fight all come from (sessionSeed, castIndex), so a
// debug seed replays a session exactly.
import type { GearStats } from '../../config/economy';
import { FISHING } from '../../config/fishing';
import type { FightProfile } from '../../config/fight';
import { SEASON_1 } from '../../config/season1';
import { generateFish, speciesTemplate, type Fish } from '../fish';
import { initialReelState, setupFight, stepReel, type FightSetup, type ReelState } from '../reel';
import { createRng } from '../rng';
import { clamp, finiteOr, lerp } from '../math';
import { castSpot, dailyCastRoll, type TodaysLake } from '../todaysLake';

/** What the loop needs from the player's gear: `gearStats()` returns a superset. */
export type FishingGear = Pick<GearStats, 'zoneBonus' | 'reelSpeed' | 'lineGraceSec' | 'biteWaitScale' | 'sizeBias'>;

export interface FishingContext {
  /** Seeds every cast of the session (`castIndex` picks the cast). The debug bridge can set it. */
  sessionSeed: number;
  gear: FishingGear;
  /** The first-session cast: a quick bite, a long hook window, and the guaranteed trophy catch. */
  tutorial: boolean;
  /** From `resolveFightProfiles(season.fight)`. Defaults to the bundled profiles. */
  profiles?: Readonly<Record<string, FightProfile>>;
  /** Species in this lake. Defaults to Season 1's. */
  speciesIds?: readonly string[];
  /**
   * A Today's Lake cast: what bites comes from the day, the attempt (0-based) and the spot, so every
   * player gets the same day. Pair it with `todaysLakeGear()` and `tutorial: false`.
   */
  daily?: DailyCast | null;
}

export interface DailyCast {
  lake: TodaysLake;
  attempt: number;
}

/** The player's swipe from the cast ring, in dp. Up is negative `dy`. */
export interface Swipe {
  dx: number;
  dy: number;
}

export interface CastTarget {
  /** 0–1. */
  power: number;
  /** Radians, negative to the left. */
  aimRad: number;
  distanceM: number;
}

export type FishingState =
  | { phase: 'idle'; castIndex: number }
  | { phase: 'casting'; castIndex: number; t: number; flightSec: number; target: CastTarget; forced: boolean }
  | { phase: 'waiting'; castIndex: number; t: number; biteAtSec: number; target: CastTarget }
  | { phase: 'bite'; castIndex: number; t: number; windowSec: number; target: CastTarget; fish: Fish }
  | { phase: 'fighting'; castIndex: number; target: CastTarget; fish: Fish; setup: FightSetup; reel: ReelState }
  | { phase: 'landed'; castIndex: number; fish: Fish; fightSec: number }
  | { phase: 'escaped'; castIndex: number; fish: Fish }
  | { phase: 'missed'; castIndex: number; fish: Fish };

export type FishingCue = 'cast' | 'splash' | 'bite' | 'hooked' | 'missed' | 'run_warning' | 'landed' | 'escaped' | 'reeled_in';

export interface FishingStep {
  state: FishingState;
  cues: FishingCue[];
}

const same = (state: FishingState): FishingStep => ({ state, cues: [] });

export const initialFishingState = (castIndex = 0): FishingState => ({ phase: 'idle', castIndex });

/** Maps a swipe to a cast. Null when it's too short (or not upward enough) to count. */
export function castTargetFor(swipe: Swipe): CastTarget | null {
  const { cast } = FISHING;
  const up = -finiteOr(swipe.dy, 0);
  if (up < cast.minSwipeDp) return null;
  const power = clamp((up - cast.minSwipeDp) / (cast.fullSwipeDp - cast.minSwipeDp), 0, 1);
  const aimRad = clamp(Math.atan2(finiteOr(swipe.dx, 0), up), -cast.maxAimRad, cast.maxAimRad);
  return { power, aimRad, distanceM: lerp(cast.minDistanceM, cast.maxDistanceM, power) };
}

/** Everything seeded for one cast: the bite wait and the fish that bites. */
function castRoll(ctx: FishingContext, castIndex: number, target: CastTarget) {
  if (ctx.daily) {
    const roll = dailyCastRoll(ctx.daily.lake, ctx.daily.attempt, castSpot(target));
    return { waitSec: roll.waitSec * clamp(finiteOr(ctx.gear.biteWaitScale, 1), 0.3, 2), fish: roll.fish };
  }
  const rng = createRng(`cast:${finiteOr(ctx.sessionSeed, 0) >>> 0}:${castIndex}`);
  const waitSec = rng.range(FISHING.bite.minWaitSec, FISHING.bite.maxWaitSec) * clamp(finiteOr(ctx.gear.biteWaitScale, 1), 0.3, 2);
  const fishSeed = rng.int(1, 0x7fffffff);
  if (ctx.tutorial) {
    return {
      waitSec: FISHING.tutorial.biteAfterSec,
      fish: generateFish(fishSeed, FISHING.tutorial.speciesId, { quality: 'trophy' }),
    };
  }
  const ids = (ctx.speciesIds ?? SEASON_1.speciesIds).filter((id) => speciesTemplate(id) !== undefined);
  const pool = ids.length > 0 ? ids : SEASON_1.speciesIds;
  const total = pool.reduce((sum, id) => sum + (speciesTemplate(id)?.abundance ?? 0), 0);
  let pick = rng.next() * total;
  let speciesId = pool[pool.length - 1] as string;
  for (const id of pool) {
    pick -= speciesTemplate(id)?.abundance ?? 0;
    if (pick < 0) {
      speciesId = id;
      break;
    }
  }
  const sizeBias = finiteOr(ctx.gear.sizeBias, 1) * (1 + FISHING.cast.sizeBonusAtFullPower * target.power);
  return { waitSec, fish: generateFish(fishSeed, speciesId, { sizeBias }) };
}

/** Throws the line. Only from idle, and only for a real swipe. */
export function castLine(state: FishingState, swipe: Swipe): FishingStep {
  if (state.phase !== 'idle') return same(state);
  const target = castTargetFor(swipe);
  if (!target) return same(state);
  const flightSec = lerp(FISHING.cast.minFlightSec, FISHING.cast.maxFlightSec, target.power);
  return { state: { phase: 'casting', castIndex: state.castIndex, t: 0, flightSec, target, forced: false }, cues: ['cast'] };
}

/** The player taps HOOK! (or anywhere). Only counts during the bite window; an early tap does nothing. */
export function hook(state: FishingState, ctx: FishingContext): FishingStep {
  if (state.phase !== 'bite') return same(state);
  const setup = setupFight(state.fish, ctx.gear, { assist: ctx.tutorial, profiles: ctx.profiles });
  return {
    state: { phase: 'fighting', castIndex: state.castIndex, target: state.target, fish: state.fish, setup, reel: initialReelState(setup) },
    cues: ['hooked'],
  };
}

/** Debug bridge: a bite now if the lure is in the water, or right at the splash if it's in the air. */
export function forceBite(state: FishingState, ctx: FishingContext): FishingStep | null {
  if (state.phase === 'casting') return same({ ...state, forced: true });
  if (state.phase !== 'waiting') return null;
  return biteNow(state, ctx);
}

/** Winds the line back in before a bite: the cast is spent and the loop is idle again. */
export function reelIn(state: FishingState): FishingStep {
  if (state.phase !== 'casting' && state.phase !== 'waiting') return same(state);
  return { state: initialFishingState(state.castIndex + 1), cues: ['reeled_in'] };
}

/** After the result (landed, escaped, missed) has been shown: ready for the next cast. */
export function nextCast(state: FishingState): FishingState {
  return state.phase === 'landed' || state.phase === 'escaped' || state.phase === 'missed' ? initialFishingState(state.castIndex + 1) : state;
}

function biteNow(state: Extract<FishingState, { phase: 'waiting' }>, ctx: FishingContext): FishingStep {
  const { fish } = castRoll(ctx, state.castIndex, state.target);
  const windowSec = ctx.tutorial ? FISHING.tutorial.hookWindowSec : FISHING.bite.hookWindowSec;
  return { state: { phase: 'bite', castIndex: state.castIndex, t: 0, windowSec, target: state.target, fish }, cues: ['bite'] };
}

/** Advances the loop by one frame. `holding` is whether the reel button is down. */
export function tickFishing(state: FishingState, frameSec: number, holding: boolean, ctx: FishingContext): FishingStep {
  const dt = clamp(finiteOr(frameSec, 0), 0, FISHING.maxFrameSec);
  switch (state.phase) {
    case 'casting': {
      const t = state.t + dt;
      if (t < state.flightSec) return same({ ...state, t });
      const biteAtSec = state.forced ? 0 : castRoll(ctx, state.castIndex, state.target).waitSec;
      const waiting = { phase: 'waiting' as const, castIndex: state.castIndex, t: 0, biteAtSec, target: state.target };
      if (state.forced) {
        const bite = biteNow(waiting, ctx);
        return { state: bite.state, cues: ['splash', ...bite.cues] };
      }
      return { state: waiting, cues: ['splash'] };
    }
    case 'waiting': {
      const t = state.t + dt;
      if (t < state.biteAtSec) return same({ ...state, t });
      return biteNow({ ...state, t }, ctx);
    }
    case 'bite': {
      const t = state.t + dt;
      if (t < state.windowSec) return same({ ...state, t });
      if (ctx.tutorial) {
        // The tutorial fish never gets away: it nibbles again shortly.
        const waiting = { phase: 'waiting' as const, castIndex: state.castIndex, t: 0, biteAtSec: FISHING.tutorial.rebiteAfterSec, target: state.target };
        return same(waiting);
      }
      return { state: { phase: 'missed', castIndex: state.castIndex, fish: state.fish }, cues: ['missed'] };
    }
    case 'fighting': {
      const reel = stepReel(state.setup, state.reel, holding, dt);
      const cues: FishingCue[] = reel.phase === 'warning' && state.reel.phase !== 'warning' ? ['run_warning'] : [];
      if (reel.outcome === 'landed') return { state: { phase: 'landed', castIndex: state.castIndex, fish: state.fish, fightSec: reel.t }, cues: [...cues, 'landed'] };
      if (reel.outcome === 'escaped') return { state: { phase: 'escaped', castIndex: state.castIndex, fish: state.fish }, cues: [...cues, 'escaped'] };
      return { state: { ...state, reel }, cues };
    }
    default:
      return same(state);
  }
}
