// The Tackle Box Starter fake door's timing (spec §6), pure. The window opens when
// `first_session_complete` fires and lasts `starterWindowHours` (72). During it the offer shows
// automatically, at most once per app session (so again on the day-1 return), with a countdown.
// After it, the offer stays in the Shop. Nothing is ever charged or granted: see FakeDoorCommerce.

const HOUR_MS = 3_600_000;

export interface StarterInputs {
  /** `starter_offer_enabled` (ConfigRepo). */
  enabled: boolean;
  /** `starter_trigger_level`: the player level the offer needs. 1 = as soon as `first_session_complete` fires. */
  triggerLevel: number;
  level: number;
  /** When `first_session_complete` fired (ms since epoch), or null before it. */
  completedAt: number | null;
  /** Length of the starter window (`starterWindowHours` in the economy). */
  windowHours: number;
  now: number;
}

/**
 * - `hidden`: switched off, before `first_session_complete`, or below the trigger level;
 * - `window`: inside the starter window. It shows automatically and has a countdown chip;
 * - `shop`: the window is over. It stays at the top of the Shop, with no countdown.
 */
export type StarterPhase = 'hidden' | 'window' | 'shop';

export function starterPhase(i: StarterInputs): StarterPhase {
  if (!i.enabled || i.completedAt === null || !Number.isFinite(i.completedAt)) return 'hidden';
  if (i.level < Math.max(1, i.triggerLevel)) return 'hidden';
  return i.now - i.completedAt < i.windowHours * HOUR_MS ? 'window' : 'shop';
}

/**
 * Whole hours left in the window, for "Starter offer · 71h left". Never below 1 while the window is
 * open, and never above the window length (a clock set back can't stretch it).
 */
export function starterHoursLeft(completedAt: number, now: number, windowHours: number): number {
  const left = completedAt + windowHours * HOUR_MS - now;
  return Math.min(windowHours, Math.max(1, Math.floor(left / HOUR_MS)));
}

/** Whether to show the offer automatically: inside the window and not yet shown this app session. */
export const shouldAutoShowStarter = (phase: StarterPhase, shownThisSession: boolean) => phase === 'window' && !shownThisSession;
