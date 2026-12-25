import type { AnalyticsParams, BufferedEntry } from './types';

export interface CrashRepo {
  recordError(error: unknown, context?: AnalyticsParams): void;
  /** Breadcrumb-style log line kept with the next report. */
  log(message: string): void;
  recent(): readonly BufferedEntry[];
  clear(): void;
}
