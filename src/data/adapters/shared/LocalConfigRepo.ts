import type { ConfigRepo } from '../../ConfigRepo';
import { REMOTE_DEFAULTS, type RemoteConfigKey, type RemoteConfigValues } from '../../../config/remoteDefaults';

/**
 * Serves the bundled defaults (spec §8) plus optional overrides (tests, Maestro, the debug
 * bridge). Overrides with the wrong type are ignored, so a bad value can't break the app.
 */
export class LocalConfigRepo implements ConfigRepo {
  private values: RemoteConfigValues;

  constructor(overrides: Partial<Record<RemoteConfigKey, unknown>> = {}) {
    this.values = { ...REMOTE_DEFAULTS };
    this.apply(overrides);
  }

  async refresh(): Promise<void> {
    // Nothing remote yet. The Firebase Remote Config adapter fetches and activates here.
  }

  get<K extends RemoteConfigKey>(key: K): RemoteConfigValues[K] {
    return this.values[key];
  }

  getAll(): RemoteConfigValues {
    return { ...this.values };
  }

  /** Applies overrides whose type matches the bundled default. */
  apply(overrides: Partial<Record<RemoteConfigKey, unknown>>): void {
    const next = { ...this.values } as Record<RemoteConfigKey, unknown>;
    for (const key of Object.keys(overrides) as RemoteConfigKey[]) {
      if (!(key in REMOTE_DEFAULTS)) continue;
      const value = overrides[key];
      if (typeof value === typeof REMOTE_DEFAULTS[key]) next[key] = value;
    }
    this.values = next as RemoteConfigValues;
  }
}
