import type { CrashRepo } from '../../CrashRepo';
import type { AnalyticsParams } from '../../types';
import { BufferedCrashRepo } from '../shared/BufferedCrashRepo';
import type { FirebaseSdk } from './loadFirebase';

/**
 * Sends handled errors and breadcrumbs to Crashlytics, and keeps the on-device buffer for the
 * debug viewer.
 *
 * Uncaught JS errors (`context.uncaught`, set by the root layout's global handler) stay in the
 * buffer only: React Native Firebase installs its own global handler when Crashlytics loads, and
 * ours chains into it, so it already reports them with the JS stack. Forwarding them here too
 * would count every crash twice.
 *
 * Context values are app-defined labels (`during`, `fatal`), never free text or user IDs.
 */
export class FirebaseCrashRepo implements CrashRepo {
  constructor(
    private readonly sdk: FirebaseSdk,
    private readonly local: BufferedCrashRepo = new BufferedCrashRepo(),
  ) {}

  recordError(error: unknown, context?: AnalyticsParams): void {
    this.local.recordError(error, context);
    if (context?.uncaught) return;
    try {
      if (context) this.sdk.log(`context ${JSON.stringify(context)}`);
      this.sdk.recordError(error instanceof Error ? error : new Error(String(error)));
    } catch {
      // Crash reporting must never throw into the app.
    }
  }

  log(message: string): void {
    this.local.log(message);
    try {
      this.sdk.log(message);
    } catch {
      // Crash reporting must never throw into the app.
    }
  }

  recent() {
    return this.local.recent();
  }

  clear(): void {
    this.local.clear();
  }
}
