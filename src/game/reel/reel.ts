// The tension reel (spec §3): short and forgiving. Keep the line in the green zone.
//
// - Holding the reel button raises the tension; letting go lowers it. While the tension is inside
//   the green zone the fish comes in, at the reel's speed.
// - The fish adds a steady pull, plus runs (bursts) every few seconds. Letting go beats the steady
//   pull and roughly holds a run.
// - Runs are announced `REEL.runWarningSec` ahead (phase 'warning'), so the UI can shake and buzz.
// - Out of the zone, slack or too tight, for longer than the line's grace: the fish slips the hook.
//   Back in the zone, the grace refills.
//
// Pure and frame-rate independent: `stepReel` integrates in fixed sub-steps, so a fight plays the
// same at 30, 60 and 120 fps. Per-frame values belong in a ref, not the store (spec §9).
import { fightProfileFor, REEL, type FightProfile } from '../../config/fight';
import { createRng } from '../rng';

/** The gear numbers the reel uses. `gearStats()` in src/config/economy.ts returns a superset. */
export interface ReelGear {
  /** Extra width of the green zone, as a fraction of the bar (the rod). */
  zoneBonus: number;
  /** Reel-in speed multiplier (the reel). */
  reelSpeed: number;
  /** Seconds the line can stay out of the zone (the line). */
  lineGraceSec: number;
}

/** The fish fields the fight reads. A generated `Fish` has all of them. */
export interface FightFish {
  seed: number;
  speciesId: string;
  /** 0–1: where the fish sits on its species' size curve. Bigger fish fight harder and longer. */
  sizeQuantile: number;
}

export interface Run {
  startSec: number;
  endSec: number;
  /** Extra pull during this run, tension/s. */
  pull: number;
}

/** Everything fixed for one fight. Build it once when the fish is hooked. */
export interface FightSetup {
  speciesId: string;
  /** Steady pull, tension/s, already scaled for size. */
  pull: number;
  runs: readonly Run[];
  runStrip: number;
  /** Progress per second with the tension in the zone (1 = landed). */
  reelRate: number;
  zoneCenter: number;
  zoneHalfWidth: number;
  zoneDrift: number;
  graceSec: number;
  /** Tutorial catch: easier, and it can't escape. */
  assist: boolean;
}

export type ReelOutcome = 'fighting' | 'landed' | 'escaped';
export type FishPhase = 'calm' | 'warning' | 'run';
/** Where the tension sits. The UI shows each with its own shape and pattern, not just colour. */
export type TensionZone = 'slack' | 'good' | 'tight';

export interface ReelState {
  /** Seconds since the fish was hooked. */
  t: number;
  /** 0–1. */
  tension: number;
  /** 0–1; 1 is landed. */
  progress: number;
  /** Seconds spent out of the zone, net of recovery. The fish escapes at `graceSec`. */
  outSec: number;
  zoneLo: number;
  zoneHi: number;
  zone: TensionZone;
  phase: FishPhase;
  outcome: ReelOutcome;
}

export interface SetupFightOptions {
  /** The guaranteed tutorial catch. */
  assist?: boolean;
  /** From `resolveFightProfiles(season.fight)`. Defaults to the bundled profiles. */
  profiles?: Readonly<Record<string, FightProfile>>;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const finiteOr = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);

/** Builds the fight for a hooked fish: its pull, its run schedule (seeded) and the zone. */
export function setupFight(fish: FightFish, gear: ReelGear, options: SetupFightOptions = {}): FightSetup {
  const profile = fightProfileFor(fish.speciesId, options.profiles);
  const assist = options.assist === true;
  const q = clamp(finiteOr(fish.sizeQuantile, 0.5), 0, 1);
  const pullScale = REEL.sizePullBase + REEL.sizePullSpan * q;
  const landSec = profile.landSec * (REEL.sizeLandBase + REEL.sizeLandSpan * q) * (assist ? REEL.assist.landScale : 1);
  const runPullScale = pullScale * (assist ? REEL.assist.runPullScale : 1);

  // The run schedule comes from the fish's seed, so a replayed fish fights the same way.
  const rng = createRng(`fight:${fish.seed >>> 0}`);
  const runs: Run[] = [];
  let start = REEL.firstRunAfterSec + rng.range(0, profile.runEverySec);
  while (start < REEL.tiredAfterSec) {
    const length = profile.runSec * rng.range(0.8, 1.2);
    const jitter = rng.range(REEL.runPullJitter[0], REEL.runPullJitter[1]);
    runs.push({ startSec: start, endSec: start + length, pull: profile.runPull * runPullScale * jitter });
    start += length + profile.runEverySec * rng.range(0.6, 1.4);
  }

  const zoneHalfWidth =
    REEL.zoneHalfWidth + Math.max(0, finiteOr(gear.zoneBonus, 0)) / 2 + (assist ? REEL.assist.zoneHalfWidthBonus : 0);
  return {
    speciesId: fish.speciesId,
    pull: profile.pull * pullScale,
    runs,
    runStrip: assist ? 0 : profile.runStrip,
    reelRate: Math.max(0.1, finiteOr(gear.reelSpeed, 1)) / landSec,
    zoneCenter: REEL.zoneCenter,
    zoneHalfWidth,
    zoneDrift: profile.zoneDrift,
    graceSec: Math.max(0.5, finiteOr(gear.lineGraceSec, 1.5)),
    assist,
  };
}

/** The zone's bounds at time `t`. It drifts on a triangle wave (no Math.sin: exact everywhere). */
export function zoneAt(setup: FightSetup, t: number): { lo: number; hi: number } {
  let offset = 0;
  if (setup.zoneDrift > 0) {
    const period = REEL.zoneDriftPeriodSec;
    const phase = (((t / period) % 1) + 1) % 1; // 0..1
    const tri = phase < 0.5 ? 4 * phase - 1 : 3 - 4 * phase; // -1..1..-1
    offset = setup.zoneDrift * tri;
  }
  const center = clamp(setup.zoneCenter + offset, setup.zoneHalfWidth, 1 - setup.zoneHalfWidth);
  return { lo: center - setup.zoneHalfWidth, hi: center + setup.zoneHalfWidth };
}

/** The run in progress at `t`, if any. */
export function runAt(setup: FightSetup, t: number): Run | undefined {
  return setup.runs.find((r) => t >= r.startSec && t < r.endSec);
}

export function phaseAt(setup: FightSetup, t: number): FishPhase {
  if (runAt(setup, t)) return 'run';
  const next = setup.runs.find((r) => r.startSec > t);
  return next && next.startSec - t <= REEL.runWarningSec ? 'warning' : 'calm';
}

export function zoneOf(tension: number, zone: { lo: number; hi: number }): TensionZone {
  if (tension < zone.lo) return 'slack';
  if (tension > zone.hi) return 'tight';
  return 'good';
}

export function initialReelState(setup: FightSetup): ReelState {
  const zone = zoneAt(setup, 0);
  const tension = (zone.lo + zone.hi) / 2;
  return {
    t: 0,
    tension,
    progress: 0,
    outSec: 0,
    zoneLo: zone.lo,
    zoneHi: zone.hi,
    zone: 'good',
    phase: phaseAt(setup, 0),
    outcome: 'fighting',
  };
}

/** One fixed sub-step. */
function substep(setup: FightSetup, s: ReelState, holding: boolean, dt: number): ReelState {
  const run = runAt(setup, s.t);
  const fishPull = setup.pull + (run ? run.pull : 0);
  const tension = clamp(s.tension + ((holding ? REEL.risePerSec : -REEL.fallPerSec) + fishPull) * dt, 0, 1);
  const t = s.t + dt;
  const bounds = zoneAt(setup, t);
  const zone = zoneOf(tension, bounds);

  let progress = s.progress;
  if (zone === 'good') progress += setup.reelRate * dt;
  else if (setup.assist) progress += Math.max(setup.reelRate * REEL.assist.outOfZoneRate, 1 / REEL.assist.maxIdleSec) * dt;
  if (run) progress -= setup.runStrip * dt;
  progress = clamp(progress, 0, 1);

  const outSec = zone === 'good' ? Math.max(0, s.outSec - REEL.graceRecoverRate * dt) : s.outSec + dt;
  let outcome: ReelOutcome = 'fighting';
  if (progress >= 1) outcome = 'landed';
  else if (!setup.assist && outSec >= setup.graceSec) outcome = 'escaped';

  return {
    t,
    tension,
    progress,
    outSec: setup.assist ? Math.min(outSec, setup.graceSec) : outSec,
    zoneLo: bounds.lo,
    zoneHi: bounds.hi,
    zone,
    phase: phaseAt(setup, t),
    outcome,
  };
}

/**
 * Advances the fight by one frame. `holding` is whether the reel button is down for this frame.
 * A finished fight (landed or escaped) doesn't change.
 */
export function stepReel(setup: FightSetup, state: ReelState, holding: boolean, frameSec: number): ReelState {
  if (state.outcome !== 'fighting') return state;
  let remaining = clamp(finiteOr(frameSec, 0), 0, REEL.maxFrameSec);
  let s = state;
  while (remaining > 1e-9 && s.outcome === 'fighting') {
    const dt = Math.min(REEL.maxStepSec, remaining);
    s = substep(setup, s, holding, dt);
    remaining -= dt;
  }
  return s;
}
