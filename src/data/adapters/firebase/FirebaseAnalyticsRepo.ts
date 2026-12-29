import type { AnalyticsRepo } from '../../AnalyticsRepo';
import type { AnalyticsEventName, AnalyticsParams, AnalyticsValue, UserPropertyName } from '../../types';
import { BufferedAnalyticsRepo } from '../shared/BufferedAnalyticsRepo';
import type { FirebaseSdk } from './loadFirebase';

/** GA4 takes string and number parameters only, so booleans go out as 1 / 0. */
export function toGaParams(params?: AnalyticsParams): Record<string, string | number> | undefined {
  if (!params) return undefined;
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) {
    out[key] = typeof value === 'boolean' ? (value ? 1 : 0) : value;
  }
  return out;
}

/**
 * Sends the spec §7 events and user properties to Google Analytics for Firebase, and keeps the
 * on-device buffer so the debug viewer works the same in every build. A Firebase failure never
 * reaches the game: the SDK call is fire-and-forget.
 */
export class FirebaseAnalyticsRepo implements AnalyticsRepo {
  constructor(
    private readonly sdk: FirebaseSdk,
    private readonly local: BufferedAnalyticsRepo = new BufferedAnalyticsRepo(),
  ) {}

  logEvent(name: AnalyticsEventName, params?: AnalyticsParams): void {
    this.local.logEvent(name, params);
    try {
      this.sdk.logEvent(name, toGaParams(params));
    } catch {
      // Analytics must never break a session.
    }
  }

  setUserProperty(name: UserPropertyName, value: AnalyticsValue): void {
    this.local.setUserProperty(name, value);
    try {
      this.sdk.setUserProperty(name, String(value));
    } catch {
      // Analytics must never break a session.
    }
  }

  recent() {
    return this.local.recent();
  }

  clear(): void {
    this.local.clear();
  }
}
