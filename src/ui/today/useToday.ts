import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { DateKey } from '../../data/types';
import { dateKeyUtc } from '../../game/rng';
import { msUntilUtcMidnight } from '../../game/todaysLake';
import { useGameStore, type GameState } from '../../state';

/** Today's Lake day for a cast right now: the debug bridge's date seed, else the real UTC date. */
export const currentDayKey = (s: Pick<GameState, 'dateSeedOverride'>, now: Date = new Date()): DateKey => s.dateSeedOverride ?? dateKeyUtc(now);

/**
 * The current Today's Lake day. It rolls over at UTC midnight while the screen is up, and is
 * re-read when the app comes back to the foreground (a phone asleep over midnight).
 */
export function useDayKey(): DateKey {
  const override = useGameStore((s) => s.dateSeedOverride);
  const [real, setReal] = useState(() => dateKeyUtc(new Date()));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      // A second past midnight, so the new date is already the UTC date when it fires.
      timer = setTimeout(() => {
        setReal(dateKeyUtc(new Date()));
        arm();
      }, msUntilUtcMidnight(Date.now()) + 1000);
    };
    arm();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') setReal(dateKeyUtc(new Date()));
    });
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, []);
  return override ?? real;
}

/** `Date.now()`, refreshed every `everyMs` while `active` (for the reset countdown). */
export function useNow(everyMs: number, active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0); // catch up at once after the screen was away
    const id = setInterval(tick, everyMs);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [everyMs, active]);
  return now;
}
