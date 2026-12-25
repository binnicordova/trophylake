import type { DateKey } from './types';

export type AttemptResult = 'miss' | 'catch' | 'trophy';

export interface DailyAttempt {
  result: AttemptResult;
  /** Best weight on that attempt in tenths of a lb (spec §7 `score`), 0 for a miss. */
  weightTenthsLb: number;
}

export interface DailyRecord {
  dateKey: DateKey;
  attempts: DailyAttempt[];
}

/** Today's Lake results on this device. Percentiles are computed on the device (spec §5.2). */
export interface DailyStatsRepo {
  get(dateKey: DateKey): Promise<DailyRecord>;
  recordAttempt(dateKey: DateKey, attempt: DailyAttempt): Promise<DailyRecord>;
}
