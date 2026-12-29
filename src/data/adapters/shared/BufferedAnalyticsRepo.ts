import type { AnalyticsRepo } from '../../AnalyticsRepo';
import type { AnalyticsEventName, AnalyticsParams, AnalyticsValue, UserPropertyName } from '../../types';
import { LogBuffer } from './LogBuffer';

/** Spec §7 budget: 40 events or fewer per daily player per day. */
export const DAILY_EVENT_BUDGET = 40;

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * No Firebase project exists yet (spec §9), so events go to the console (in dev) and an on-device
 * buffer that the debug viewer shows. The Firebase adapter replaces this once a project exists.
 */
export class BufferedAnalyticsRepo implements AnalyticsRepo {
  private readonly buffer = new LogBuffer();
  private readonly userProperties: Partial<Record<UserPropertyName, AnalyticsValue>> = {};
  private day = '';
  private eventsToday = 0;

  constructor(
    private readonly options: { console?: boolean; now?: () => number } = {},
  ) {}

  logEvent(name: AnalyticsEventName, params?: AnalyticsParams): void {
    const at = (this.options.now ?? Date.now)();
    const day = utcDay(at);
    if (day !== this.day) {
      this.day = day;
      this.eventsToday = 0;
    }
    this.eventsToday += 1;
    this.buffer.push({ at, name, params });
    if (this.options.console) {
      // One string, not an object: dev logging pretty-formats object arguments on the JS thread,
      // which made each event a slow frame (perf_sample: 34 ms on the Samsung).
      console.log(`[analytics] ${name} ${JSON.stringify(params ?? {})}`);
      if (this.eventsToday === DAILY_EVENT_BUDGET + 1) {
        console.warn(`[analytics] more than ${DAILY_EVENT_BUDGET} events today (spec §7 budget)`);
      }
    }
  }

  setUserProperty(name: UserPropertyName, value: AnalyticsValue): void {
    this.userProperties[name] = value;
    this.buffer.push({ at: (this.options.now ?? Date.now)(), name: `user_property:${name}`, params: { value } });
  }

  /** Events logged on the current UTC day, for the budget check in the debug viewer. */
  countToday(): number {
    return this.eventsToday;
  }

  getUserProperties(): Readonly<Partial<Record<UserPropertyName, AnalyticsValue>>> {
    return this.userProperties;
  }

  recent() {
    return this.buffer.recent();
  }

  clear(): void {
    this.buffer.clear();
  }
}
