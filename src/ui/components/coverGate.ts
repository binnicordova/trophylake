// The startup cover's lift rule (AIN-130), kept pure so it's unit-tested.

/** The cover never stays longer than this after it mounts, even if the lake never draws a frame. */
export const COVER_MAX_MS = 4000;

export type CoverLiftReason = 'warm' | 'timeout';

export interface CoverGate {
  /** The lake has warmed up (LakeCanvas `onWarm`). */
  warm(): void;
  /** Unmount: cancels the timer, and nothing lifts after this. */
  dispose(): void;
}

/**
 * Calls `onLift` once, at the first of: `warm()`, or `timeoutMs` of wall-clock time after creation.
 * The warm-up only reports from rendered frames, so on a device whose GL context never draws, the
 * timeout is what lifts the cover and lets taps through to Home.
 */
export function createCoverGate(onLift: (reason: CoverLiftReason) => void, timeoutMs: number = COVER_MAX_MS): CoverGate {
  let done = false;
  const finish = () => {
    done = true;
    clearTimeout(timer);
  };
  const lift = (reason: CoverLiftReason) => {
    if (done) return;
    finish();
    onLift(reason);
  };
  const timer = setTimeout(() => lift('timeout'), timeoutMs);
  return { warm: () => lift('warm'), dispose: finish };
}
