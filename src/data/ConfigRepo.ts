import type { RemoteConfigKey, RemoteConfigValues } from '../config/remoteDefaults';

/**
 * Remote config with bundled defaults (spec §8). The Local adapter serves the defaults plus any
 * in-memory overrides; a Firebase Remote Config adapter replaces it once a project exists.
 */
export interface ConfigRepo {
  /** Fetches and activates remote values when an adapter supports it. Never throws. */
  refresh(): Promise<void>;
  get<K extends RemoteConfigKey>(key: K): RemoteConfigValues[K];
  getAll(): RemoteConfigValues;
}
