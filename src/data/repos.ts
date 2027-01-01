// The repository container. Everything outside src/data talks to these interfaces only; the
// implementations behind them are Local (Expo Go default), Stub (Jest, Maestro) and Firebase
// (analytics and crash reports in store and development builds, see adapters/firebase).
import type { AnalyticsRepo } from './AnalyticsRepo';
import type { AuthRepo } from './AuthRepo';
import type { CommerceRepo } from './CommerceRepo';
import type { ConfigRepo } from './ConfigRepo';
import type { CrashRepo } from './CrashRepo';
import type { DailyStatsRepo } from './DailyStatsRepo';
import type { PlayerRepo } from './PlayerRepo';
import type { SeasonRepo } from './SeasonRepo';
import type { ShareRepo } from './ShareRepo';
import type { UpdatesRepo } from './UpdatesRepo';
import type { RemoteConfigKey } from '../config/remoteDefaults';
import { BufferedAnalyticsRepo } from './adapters/shared/BufferedAnalyticsRepo';
import { BufferedCrashRepo } from './adapters/shared/BufferedCrashRepo';
import { FakeDoorCommerce } from './adapters/shared/FakeDoorCommerce';
import { LocalAuthRepo, LocalDailyStatsRepo } from './adapters/shared/KeyValueRepos';
import { LocalConfigRepo } from './adapters/shared/LocalConfigRepo';
import { LocalSeasonRepo } from './adapters/shared/LocalSeasonRepo';
import { ExpoGoUpdatesRepo } from './adapters/local/ExpoGoUpdatesRepo';
import { MemoryPlayerRepo, StubShareRepo } from './adapters/stub/stubs';

export type RepoMode = 'local' | 'stub';

export interface Repos {
  mode: RepoMode;
  auth: AuthRepo;
  player: PlayerRepo;
  season: SeasonRepo;
  dailyStats: DailyStatsRepo;
  share: ShareRepo;
  config: ConfigRepo;
  analytics: AnalyticsRepo;
  crash: CrashRepo;
  commerce: CommerceRepo;
  updates: UpdatesRepo;
}

/** Wires the repos that sit on top of a key-value store and the config. */
export function assembleRepos(
  mode: RepoMode,
  parts: {
    player: PlayerRepo;
    share: ShareRepo;
    updates?: UpdatesRepo;
    config?: LocalConfigRepo;
    console?: boolean;
    analytics?: AnalyticsRepo;
    crash?: CrashRepo;
    commerce?: CommerceRepo;
  },
): Repos {
  const config = parts.config ?? new LocalConfigRepo();
  return {
    mode,
    player: parts.player,
    share: parts.share,
    config,
    auth: new LocalAuthRepo(parts.player),
    dailyStats: new LocalDailyStatsRepo(parts.player),
    season: new LocalSeasonRepo(config),
    analytics: parts.analytics ?? new BufferedAnalyticsRepo({ console: parts.console }),
    crash: parts.crash ?? new BufferedCrashRepo({ console: parts.console }),
    commerce:
      parts.commerce ??
      new FakeDoorCommerce({
        starterUsd: config.get('starter_price_usd'),
        passUsd: config.get('pass_price_usd'),
        seasonNumber: Number(config.get('season_id').replace(/\D/g, '')) || 1,
      }),
    updates: parts.updates ?? new ExpoGoUpdatesRepo(),
  };
}

/** In-memory repos for Jest and Maestro: nothing touches the disk, the network or a share sheet. */
export function createStubRepos(configOverrides: Partial<Record<RemoteConfigKey, unknown>> = {}): Repos {
  return assembleRepos('stub', {
    player: new MemoryPlayerRepo(),
    share: new StubShareRepo(),
    config: new LocalConfigRepo(configOverrides),
  });
}

let current: Repos | null = null;
let factory: () => Repos = () => createStubRepos();

/** Set once at startup (src/data/index.ts picks Local or Stub). */
export function setRepoFactory(make: () => Repos): void {
  factory = make;
  current = null;
}

export function getRepos(): Repos {
  if (!current) current = factory();
  return current;
}

/** Tests only: swap in a fresh set. */
export function setRepos(repos: Repos | null): void {
  current = repos;
}
