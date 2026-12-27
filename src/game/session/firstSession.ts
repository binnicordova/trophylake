// First-session and session-level bookkeeping (spec §4 and §7), pure: tutorial steps, the return
// visit day bucket, the per-session tally behind `loop_complete` (session_summary), and the numbers
// behind `perf_sample`. The UI's SessionTracker turns these into analytics events.
import type { CatchChoice, CatchReward } from '../../config/economy';
import type { FishingCue } from '../fishing';

/** The guided first catch, in order. `tutorial_step` reports the 1-based step and its name. */
export const TUTORIAL_STEPS = ['cast', 'hook', 'reel', 'keep', 'mount'] as const;
export type TutorialStepName = (typeof TUTORIAL_STEPS)[number];

/** Spec §7 `return_visit` day buckets, counted in UTC days since the first open. */
export type ReturnBucket = 'd1' | 'd2_6' | 'd7' | 'd8_29' | 'd30p';

/** App sessions with a cast that `first_session_complete` needs (spec §4: "2 fishing sessions"). */
export const FIRST_SESSION_FISHING_SESSIONS = 2;

/** The first-session progress `isFirstSessionComplete` reads. */
export interface FirstSessionProgress {
  tutorialStep: number;
  firstRewardAt: number | null;
  fishingSessions: number;
  firstDailyAttemptAt: number | null;
}

/**
 * Spec §4: `first_session_complete` fires after all of the tutorial catch, 2 fishing sessions, the
 * first trophy kept (and mounted) and the first Today's Lake attempt.
 */
export const isFirstSessionComplete = (p: FirstSessionProgress) =>
  p.tutorialStep >= TUTORIAL_STEPS.length &&
  p.firstRewardAt !== null &&
  p.fishingSessions >= FIRST_SESSION_FISHING_SESSIONS &&
  p.firstDailyAttemptAt !== null;

/** At most this many `loop_complete` (trophy_kept) events per app session, for the 40 events/day budget. */
export const TROPHY_KEPT_PER_SESSION = 5;

const DAY_KEY = /^(\d{4})(\d{2})(\d{2})$/;

/** Whole UTC days from `from` to `to` (both `YYYYMMDD`). NaN when either key is malformed. */
export function daysBetween(from: string, to: string): number {
  const a = DAY_KEY.exec(from);
  const b = DAY_KEY.exec(to);
  if (!a || !b) return Number.NaN;
  const ms = (m: RegExpExecArray) => Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

/** The `return_visit` bucket for opening on `today`, or null on the first day (or a clock gone backwards). */
export function returnBucket(firstDay: string, today: string): ReturnBucket | null {
  const d = daysBetween(firstDay, today);
  if (!Number.isFinite(d) || d < 1) return null;
  if (d === 1) return 'd1';
  if (d <= 6) return 'd2_6';
  if (d === 7) return 'd7';
  if (d <= 29) return 'd8_29';
  return 'd30p';
}

/** What happened in one app session (foreground to background). Never sent per cast. */
export interface SessionTally {
  startedAt: number;
  casts: number;
  catches: number;
  escaped: number;
  missed: number;
  kept: number;
  released: number;
  sold: number;
  coins: number;
  xp: number;
  bestWeightLb: number;
  trophyKeptSent: number;
}

export const emptyTally = (startedAt: number): SessionTally => ({
  startedAt,
  casts: 0,
  catches: 0,
  escaped: 0,
  missed: 0,
  kept: 0,
  released: 0,
  sold: 0,
  coins: 0,
  xp: 0,
  bestWeightLb: 0,
  trophyKeptSent: 0,
});

export function tallyCue(t: SessionTally, cue: FishingCue): SessionTally {
  switch (cue) {
    case 'cast':
      return { ...t, casts: t.casts + 1 };
    case 'landed':
      return { ...t, catches: t.catches + 1 };
    case 'escaped':
      return { ...t, escaped: t.escaped + 1 };
    case 'missed':
      return { ...t, missed: t.missed + 1 };
    default:
      return t;
  }
}

export function tallyChoice(t: SessionTally, choice: CatchChoice, reward: CatchReward, weightLb: number): SessionTally {
  return {
    ...t,
    kept: t.kept + (choice === 'keep' ? 1 : 0),
    released: t.released + (choice === 'release' ? 1 : 0),
    sold: t.sold + (choice === 'sell' ? 1 : 0),
    coins: t.coins + reward.coins,
    xp: t.xp + reward.xp,
    bestWeightLb: Math.max(t.bestWeightLb, Number.isFinite(weightLb) ? weightLb : 0),
  };
}

/** `loop_complete` params for the session, or null when the player didn't cast (nothing to report). */
export function sessionSummaryParams(t: SessionTally, now: number): Record<string, string | number> | null {
  if (t.casts === 0) return null;
  return {
    kind: 'session_summary',
    casts: t.casts,
    catches: t.catches,
    escaped: t.escaped,
    missed: t.missed,
    kept: t.kept,
    released: t.released,
    sold: t.sold,
    coins: t.coins,
    xp: t.xp,
    best_lb_x10: Math.round(t.bestWeightLb * 10),
    duration_sec: Math.max(0, Math.round((now - t.startedAt) / 1000)),
  };
}

/** The 5th-percentile fps of a run of frame times (ms): 1000 over the 95th-percentile frame time. */
export function fpsP5(frameTimesMs: readonly number[]): number {
  const times = frameTimesMs.filter((v) => Number.isFinite(v) && v > 0);
  if (times.length === 0) return 0;
  const sorted = [...times].sort((a, b) => a - b);
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] as number;
  return Math.round((1000 / p95) * 10) / 10;
}

/** A coarse device tier from measured smoothness (no device database in Expo Go). */
export function deviceTierFor(p5Fps: number): 'high' | 'mid' | 'low' {
  if (p5Fps >= 50) return 'high';
  if (p5Fps >= 30) return 'mid';
  return 'low';
}
