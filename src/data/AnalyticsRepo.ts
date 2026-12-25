import type { AnalyticsEventName, AnalyticsParams, AnalyticsValue, BufferedEntry, UserPropertyName } from './types';

export interface AnalyticsRepo {
  logEvent(name: AnalyticsEventName, params?: AnalyticsParams): void;
  setUserProperty(name: UserPropertyName, value: AnalyticsValue): void;
  /** Most recent entries first. Feeds the debug viewer. */
  recent(): readonly BufferedEntry[];
  clear(): void;
}
