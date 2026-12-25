// Public entry for the data layer. UI, game and scene code import from here only.
import { createLocalRepos } from './adapters/local/createLocalRepos';
import { createStubRepos, setRepoFactory } from './repos';

// `EXPO_PUBLIC_REPOS=stub npx expo start` runs the app on in-memory repos (Maestro, demos).
setRepoFactory(() => (process.env.EXPO_PUBLIC_REPOS === 'stub' ? createStubRepos() : createLocalRepos()));

export { getRepos, createStubRepos, setRepos, type Repos, type RepoMode } from './repos';
export type * from './types';
export type { AnalyticsRepo } from './AnalyticsRepo';
export type { AuthRepo, AuthUser } from './AuthRepo';
export type { CommerceRepo, Product, PurchaseOutcome, Sku } from './CommerceRepo';
export type { ConfigRepo } from './ConfigRepo';
export type { CrashRepo } from './CrashRepo';
export type { AttemptResult, DailyAttempt, DailyRecord, DailyStatsRepo } from './DailyStatsRepo';
export type { PlayerRepo } from './PlayerRepo';
export type { SeasonConfig, SeasonPalette, SeasonRepo } from './SeasonRepo';
export type { ShareRepo, ShareResult, ShareSurface } from './ShareRepo';
export type { UpdateCheck, UpdatesInfo, UpdatesRepo } from './UpdatesRepo';
