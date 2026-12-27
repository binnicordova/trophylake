// Turns the fishing loop and the player's choices into the spec §7 first-session and session events,
// all through AnalyticsRepo:
// - `tutorial_begin`, `tutorial_step` (cast, hook, reel, keep, mount), `tutorial_complete` and
//   `first_reward_claimed` (the first trophy kept and mounted, spec §4);
// - `loop_complete`: `trophy_kept` on a Keep (capped per session) and `session_summary` when the app
//   leaves the foreground. Never one event per cast;
// - `return_visit` once per later UTC day, on a cold start or a return to the foreground, and
//   `perf_sample` once per launch.
// A session runs from a cold start or a return to the foreground until the app goes to the background.
// Tutorial progress is saved in the store, so a relaunch mid-tutorial never repeats an event.
import type { CatchChoice, CatchReward } from '../../config/economy';
import type { AnalyticsRepo } from '../../data/AnalyticsRepo';
import type { AnalyticsParams, DateKey } from '../../data/types';
import type { Fish } from '../../game/fish';
import type { FishingCue } from '../../game/fishing';
import {
  deviceTierFor,
  emptyTally,
  fpsP5,
  sessionSummaryParams,
  tallyChoice,
  tallyCue,
  TROPHY_KEPT_PER_SESSION,
  TUTORIAL_STEPS,
  type SessionTally,
  type TutorialStepName,
} from '../../game/session';
import type { GameStore } from '../../state/gameStore';

/** Fewer frames than this (about 10 s at 60 fps) is too short a window for `perf_sample`. */
export const PERF_MIN_FRAMES = 600;

export interface SessionTrackerDeps {
  analytics: Pick<AnalyticsRepo, 'logEvent' | 'setUserProperty'>;
  store: GameStore;
  /** Milliseconds since epoch. */
  now?: () => number;
  /** When the app was opened (ms since epoch), for the first-session timings. */
  openedAt: number;
  /** Debug log lines (`TL_TIMING …`) for QA scripts; omit in release. */
  log?: (line: string) => void;
}

export interface ChoiceOutcome {
  /** The first trophy was mounted on the wall (show the "Mounted!" message). */
  mountedFirstTrophy: boolean;
}

const stepIndex = (name: TutorialStepName) => TUTORIAL_STEPS.indexOf(name);

export class SessionTracker {
  private tally: SessionTally;
  private perfSent = false;
  private inBackground = false;
  private readonly now: () => number;

  constructor(private readonly deps: SessionTrackerDeps) {
    this.now = deps.now ?? Date.now;
    this.tally = emptyTally(this.now());
  }

  private secSinceOpen() {
    return Math.round((this.now() - this.deps.openedAt) / 100) / 10;
  }

  private log(name: Parameters<AnalyticsRepo['logEvent']>[0], params: AnalyticsParams) {
    this.deps.analytics.logEvent(name, params);
  }

  /** Saves the step and logs it, once and in order. */
  private step(name: TutorialStepName) {
    const store = this.deps.store.getState();
    const i = stepIndex(name);
    if (!store.advanceTutorial(i + 1)) return false;
    const sec = this.secSinceOpen();
    this.log('tutorial_step', { step: i + 1, name, sec_since_open: sec });
    this.deps.log?.(`TL_TIMING tutorial_${name}=${sec}`);
    return true;
  }

  /** Records an open on `day` (UTC) and logs `return_visit` on the first open of a later day. */
  private recordOpen(day: DateKey) {
    const open = this.deps.store.getState().recordOpen(day);
    if (open.returnBucket) this.log('return_visit', { day_bucket: open.returnBucket });
  }

  /** The home screen is up with the save loaded (on `day`, UTC). */
  onReady(day: DateKey) {
    this.recordOpen(day);
    const store = this.deps.store.getState();
    // A player who has never caught a fish starts (or resumes) the tutorial.
    if (store.catchesTotal === 0 && store.advanceTutorial(0)) {
      const sec = this.secSinceOpen();
      this.log('tutorial_begin', { sec_since_open: sec });
      this.deps.log?.(`TL_TIMING ready=${sec}`);
    }
  }

  /** Every loop cue. `tutorial` is whether this cast is the guided first catch. */
  onCue(cue: FishingCue, tutorial: boolean) {
    this.tally = tallyCue(this.tally, cue);
    if (!tutorial) return;
    if (cue === 'cast') this.step('cast');
    else if (cue === 'hooked') this.step('hook');
    else if (cue === 'landed') this.step('reel');
  }

  /**
   * The player resolved a catch. On the tutorial catch, a Keep also mounts the fish as the first
   * trophy: `first_reward_claimed`, then `tutorial_complete`.
   */
  onChoice(choice: CatchChoice, reward: CatchReward, fish: Fish, tutorial: boolean): ChoiceOutcome {
    this.tally = tallyChoice(this.tally, choice, reward, fish.weightLb);
    const store = this.deps.store.getState();
    if (choice === 'keep' && this.tally.trophyKeptSent < TROPHY_KEPT_PER_SESSION) {
      this.tally = { ...this.tally, trophyKeptSent: this.tally.trophyKeptSent + 1 };
      this.log('loop_complete', {
        kind: 'trophy_kept',
        species: fish.speciesId,
        rarity: fish.rarity,
        weight_lb_x10: Math.round(fish.weightLb * 10),
        first: tutorial,
      });
    }
    if (!tutorial || choice !== 'keep') return { mountedFirstTrophy: false };

    this.step('keep');
    const kept = store.collection.find((k) => k.fish.seed === fish.seed && !k.mounted) ?? store.collection[store.collection.length - 1];
    if (!kept || !store.mountTrophy(kept.id)) return { mountedFirstTrophy: false };
    this.step('mount');
    if (store.claimFirstReward(this.now())) {
      const sec = this.secSinceOpen();
      this.log('first_reward_claimed', { reward: 'first_trophy', species: fish.speciesId, xp: reward.xp, sec_since_open: sec });
      this.log('tutorial_complete', { sec_since_open: sec });
      this.deps.log?.(`TL_TIMING first_reward=${sec}`);
    }
    return { mountedFirstTrophy: true };
  }

  /** The app left the foreground: report the session (if the player cast) and start a new one. */
  onBackground() {
    const params = sessionSummaryParams(this.tally, this.now());
    if (params) this.log('loop_complete', params);
    this.tally = emptyTally(this.now());
    this.inBackground = true;
  }

  /**
   * The app came back from the background (on `day`, UTC): a new session starts now, so time spent
   * in the background never counts, and a return on a later day logs `return_visit` like a cold start.
   * Ignored unless `onBackground` ran first (e.g. iOS `inactive` → `active` is not a new session).
   */
  onForeground(day: DateKey) {
    if (!this.inBackground) return;
    this.inBackground = false;
    this.tally = emptyTally(this.now());
    // Before the save has loaded, `onReady` records the open instead.
    if (this.deps.store.getState().hydrated) this.recordOpen(day);
  }

  /** Once per launch, from a window of recent frame times (ms). False if not sent. */
  samplePerf(frameTimesMs: readonly number[], qualityLevel: string): boolean {
    const times = frameTimesMs.filter((v) => Number.isFinite(v) && v > 0);
    if (this.perfSent || times.length < PERF_MIN_FRAMES) return false;
    this.perfSent = true;
    const total = times.reduce((a, b) => a + b, 0);
    const avg = Math.round(((times.length * 1000) / total) * 10) / 10;
    const p5 = fpsP5(times);
    const tier = deviceTierFor(p5);
    this.log('perf_sample', { fps_avg: avg, fps_p5: p5, device_tier: tier, quality_level: qualityLevel });
    this.deps.analytics.setUserProperty('device_tier', tier);
    return true;
  }
}
