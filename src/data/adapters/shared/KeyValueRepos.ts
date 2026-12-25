// Repos that only need a key-value store. They run on any PlayerRepo (AsyncStorage on the
// device, memory in tests and Maestro), so they hold no vendor imports themselves.
import type { AuthRepo, AuthUser } from '../../AuthRepo';
import type { DailyAttempt, DailyRecord, DailyStatsRepo } from '../../DailyStatsRepo';
import type { PlayerRepo } from '../../PlayerRepo';
import type { DateKey } from '../../types';

const UID_KEY = 'trophylake.uid';
const DAILY_PREFIX = 'trophylake.daily.';

const randomId = () =>
  `anon_${Date.now().toString(36)}${Math.floor(Math.random() * 0xffffffff)
    .toString(36)
    .padStart(7, '0')}`;

/** Anonymous per-install id until Firebase Auth exists. */
export class LocalAuthRepo implements AuthRepo {
  private user: Promise<AuthUser> | null = null;

  constructor(
    private readonly storage: PlayerRepo,
    private readonly makeId: () => string = randomId,
  ) {}

  /** Calls share one promise, so two callers on the first launch get the same uid. */
  ensureUser(): Promise<AuthUser> {
    this.user ??= this.loadOrCreate().catch((e: unknown) => {
      this.user = null; // let the next call try again
      throw e;
    });
    return this.user;
  }

  private async loadOrCreate(): Promise<AuthUser> {
    let uid = await this.storage.load(UID_KEY);
    if (!uid) {
      uid = this.makeId();
      await this.storage.save(UID_KEY, uid);
    }
    return { uid, isAnonymous: true };
  }
}

export class LocalDailyStatsRepo implements DailyStatsRepo {
  constructor(private readonly storage: PlayerRepo) {}

  async get(dateKey: DateKey): Promise<DailyRecord> {
    const raw = await this.storage.load(DAILY_PREFIX + dateKey);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as DailyRecord;
        if (parsed.dateKey === dateKey && Array.isArray(parsed.attempts)) return parsed;
      } catch {
        // A corrupt record starts the day fresh rather than crashing.
      }
    }
    return { dateKey, attempts: [] };
  }

  async recordAttempt(dateKey: DateKey, attempt: DailyAttempt): Promise<DailyRecord> {
    const record = await this.get(dateKey);
    const next: DailyRecord = { dateKey, attempts: [...record.attempts, attempt] };
    await this.storage.save(DAILY_PREFIX + dateKey, JSON.stringify(next));
    return next;
  }
}
