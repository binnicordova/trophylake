// Turns the fishing loop and the player's choices into the spec §7 first-session and session events,
// all through AnalyticsRepo:
// - `tutorial_begin`, `tutorial_step` (cast, hook, reel, keep, mount), `tutorial_complete` and
//   `first_reward_claimed` (the first trophy kept and mounted, spec §4);
// - `loop_complete`: `trophy_kept` on a Keep (capped per session) and `session_summary` when the app
//   leaves the foreground. Never one event per cast;
// - `return_visit` once per later UTC day, on a cold start or a return to the foreground, and
//   `perf_sample` once per launch;
// - Today's Lake: `level_start` when an attempt's cast goes out and `level_end` when it ends
//   (`level_id=lake_YYYYMMDD`, `score` = the day's best weight in tenths of a lb), one pair per attempt;
// - `first_session_complete` once the tutorial catch, 2 fishing sessions, the first trophy and the
//   first Today's Lake attempt are all done (spec §4).
// A session runs from a cold start or a return to the foreground until the app goes to the background.
// Tutorial progress is saved in the store, so a relaunch mid-tutorial never repeats an event.
import type { CatchChoice, CatchReward } from '../../config/economy';
import type { AnalyticsRepo } from '../../data/AnalyticsRepo';
import type { AnalyticsParams, DateKey } from '../../data/types';
import type { Fish } from '../../game/fish';
import type { FishingCue } from '../../game/fishing';
import { attemptFor, bestScore, type TodaysLake } from '../../game/todaysLake';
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
import type { FinishedAttempt, GameStore } from '../../state/gameStore';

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

/** A Today's Lake cast: the day's lake, and the fish once one is landed. */
export interface DailyCue {
  lake: TodaysLake;
  landed?: Fish | null;
}

/** Cues that end a cast without a fish: the attempt is a miss. */
const MISS_CUES: readonly FishingCue[] = ['escaped', 'missed', 'reeled_in'];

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

  /** Logs `first_session_complete` the one time spec §4's checklist is done. */
  private maybeCompleteFirstSession() {
    const store = this.deps.store.getState();
    if (!store.completeFirstSession(this.now())) return;
    const sec = this.secSinceOpen();
    this.log('first_session_complete', { fishing_sessions: store.firstSession.fishingSessions, sec_since_open: sec });
    this.deps.log?.(`TL_TIMING first_session_complete=${sec}`);
  }

  private levelEnd(done: FinishedAttempt, extra: AnalyticsParams = {}) {
    this.log('level_end', {
      level_id: `lake_${done.dateKey}`,
      attempt: done.index + 1,
      result: done.attempt.result,
      success: done.attempt.result !== 'miss',
      weight_lb_x10: done.attempt.weightTenthsLb,
      score: bestScore(done.attempts),
      ...extra,
    });
    this.maybeCompleteFirstSession();
  }

  /** The home screen is up with the save loaded (on `day`, UTC). */
  onReady(day: DateKey) {
    this.recordOpen(day);
    // A Today's Lake cast that was out when the app was killed still spent its attempt.
    const abandoned = this.deps.store.getState().settleOpenAttempt(this.now());
    if (abandoned) this.levelEnd(abandoned, { abandoned: true });
    const store = this.deps.store.getState();
    // A player who has never caught a fish starts (or resumes) the tutorial.
    if (store.catchesTotal === 0 && store.advanceTutorial(0)) {
      const sec = this.secSinceOpen();
      this.log('tutorial_begin', { sec_since_open: sec });
      this.deps.log?.(`TL_TIMING ready=${sec}`);
    }
  }

  /**
   * Every loop cue. `tutorial` is whether this cast is the guided first catch; `daily` is set on a
   * Today's Lake cast.
   */
  onCue(cue: FishingCue, tutorial: boolean, daily?: DailyCue | null) {
    const firstCast = cue === 'cast' && this.tally.casts === 0;
    this.tally = tallyCue(this.tally, cue);
    if (firstCast) {
      this.deps.store.getState().countFishingSession();
      this.maybeCompleteFirstSession();
    }
    if (daily) this.onDailyCue(cue, daily);
    if (!tutorial) return;
    if (cue === 'cast') this.step('cast');
    else if (cue === 'hooked') this.step('hook');
    else if (cue === 'landed') this.step('reel');
  }

  private onDailyCue(cue: FishingCue, daily: DailyCue) {
    const store = this.deps.store.getState();
    if (cue === 'cast') {
      const index = store.startDailyAttempt(daily.lake.dateKey);
      if (index !== null) this.log('level_start', { level_id: daily.lake.levelId, attempt: index + 1 });
      return;
    }
    const landed = cue === 'landed';
    if (!landed && !MISS_CUES.includes(cue)) return;
    const done = store.finishDailyAttempt(attemptFor(daily.lake, landed ? (daily.landed ?? null) : null), this.now());
    if (done) this.levelEnd(done);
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
      this.maybeCompleteFirstSession();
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
