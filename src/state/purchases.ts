// Real purchases: the one place that turns store results into saved entitlements. Order matters:
// grant → save to the device → only then finish (acknowledge/consume) with the store. If the save
// fails, the purchase stays unfinished and the next restore grants it again (Play keeps an
// unacknowledged purchase for 3 days before refunding it, and the app restores on every start).
import { useSyncExternalStore } from 'react';
import type { AnalyticsRepo } from '../data/AnalyticsRepo';
import type { CommerceRepo, PurchaseOutcome, Sku, StorePurchase } from '../data/CommerceRepo';
import type { ConfigRepo } from '../data/ConfigRepo';
import type { CrashRepo } from '../data/CrashRepo';
import type { PlayerRepo } from '../data/PlayerRepo';
import {
  emptyEntitlements,
  isOwned,
  parseEntitlements,
  restoreFromHistory,
  storeCallsAllowed,
  type EntitlementSave,
} from '../game/iap/entitlements';

export const ENTITLEMENTS_KEY = 'trophylake.entitlements';

export type PurchaseSurface = 'trophy_card' | 'shop';
export type RestoreSource = 'start' | 'button';

export interface PurchaseDeps {
  commerce: CommerceRepo;
  config: Pick<ConfigRepo, 'get'>;
  storage: PlayerRepo;
  analytics: Pick<AnalyticsRepo, 'logEvent' | 'setUserProperty'>;
  crash: Pick<CrashRepo, 'recordError'>;
  now?: () => number;
}

export interface RestoreSummary {
  /** False when no store call was made (flag off, no store) or it failed. */
  ok: boolean;
  /** SKUs newly granted. */
  granted: string[];
}

export class PurchaseService {
  private save: EntitlementSave = emptyEntitlements();
  private loaded: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private subscribers = new Set<() => void>();
  private unsubscribeStore: (() => void) | null = null;
  private readonly now: () => number;

  constructor(private readonly deps: PurchaseDeps) {
    this.now = deps.now ?? Date.now;
  }

  /** `purchases_enabled` is on and there is a store here. With it off, nothing calls the store. */
  get storeCallsAllowed(): boolean {
    return storeCallsAllowed(this.deps.config.get('purchases_enabled'), this.deps.commerce.purchasesOpen);
  }

  get snapshot(): EntitlementSave {
    return this.save;
  }

  owns(sku: string): boolean {
    return isOwned(this.save, sku);
  }

  subscribe = (fn: () => void): (() => void) => {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  };

  /** Loads the saved entitlements (once). Works offline and with the flag off. */
  load(): Promise<void> {
    this.loaded ??= this.deps.storage
      .load(ENTITLEMENTS_KEY)
      .then((raw) => this.set(parseEntitlements(raw)))
      .catch((e: unknown) => this.deps.crash.recordError(e, { during: 'entitlements_load' }));
    return this.loaded;
  }

  /** App start: load, then (flag on, store here) restore from the store's history and listen for late payments. */
  async start(): Promise<RestoreSummary> {
    await this.load();
    if (!this.storeCallsAllowed) return { ok: false, granted: [] };
    this.unsubscribeStore ??= this.deps.commerce.onPurchaseUpdate((p) => {
      void this.serial(() => this.grantAndFinish([p]));
    });
    return this.restore('start');
  }

  /** The Restore button and app start. */
  restore(source: RestoreSource): Promise<RestoreSummary> {
    return this.serial(async () => {
      await this.load();
      if (!this.storeCallsAllowed) return { ok: false, granted: [] };
      let history: StorePurchase[];
      try {
        history = await this.deps.commerce.restore();
      } catch (e) {
        this.deps.crash.recordError(e, { during: 'iap_restore' });
        if (source === 'button') this.deps.analytics.logEvent('iap_restore', { source, result: 'failed', restored: 0 });
        return { ok: false, granted: [] };
      }
      const granted = await this.grantAndFinish(history);
      // On start, log only when something came back (the 40 events a day budget).
      if (source === 'button' || granted.length > 0) this.deps.analytics.logEvent('iap_restore', { source, result: 'ok', restored: granted.length });
      return { ok: true, granted };
    });
  }

  /** A buy button. Grants only a paid purchase; pending, cancelled and failed grant nothing. */
  buy(sku: Sku, surface: PurchaseSurface): Promise<PurchaseOutcome> {
    return this.serial(async () => {
      await this.load();
      if (!this.storeCallsAllowed) return { status: 'unavailable' } as const;
      if (this.owns(sku)) return { status: 'already_owned' } as const;
      let outcome: PurchaseOutcome;
      try {
        outcome = await this.deps.commerce.purchase(sku);
      } catch (e) {
        this.deps.crash.recordError(e, { during: 'iap_purchase' });
        outcome = { status: 'failed', reason: 'exception' };
      }
      if (outcome.status === 'purchased') {
        const granted = await this.grantAndFinish([outcome.purchase]);
        if (granted.length === 0 && !this.owns(sku)) outcome = { status: 'failed', reason: 'not_granted' };
      }
      this.deps.analytics.logEvent('iap_purchase_result', {
        sku,
        surface,
        result: outcome.status,
        ...(outcome.status === 'failed' ? { reason: outcome.reason.slice(0, 40) } : {}),
      });
      return outcome;
    }).then(async (outcome) => {
      // The store says it's owned but this device didn't know: re-derive from history.
      if (outcome.status === 'already_owned' && !this.owns(sku)) await this.restore('button');
      return outcome;
    });
  }

  /** Grant → save → finish. Returns the SKUs newly granted. */
  private async grantAndFinish(purchases: readonly StorePurchase[]): Promise<string[]> {
    const before = this.save;
    const r = restoreFromHistory(before, purchases, this.now());
    if (r.save !== before) {
      try {
        await this.deps.storage.save(ENTITLEMENTS_KEY, JSON.stringify(r.save));
      } catch (e) {
        // Don't finish: the store keeps the purchase and the next restore grants it again.
        this.deps.crash.recordError(e, { during: 'entitlements_save' });
        this.set(r.save); // the player still gets it this session
        return r.granted;
      }
      this.set(r.save);
    }
    for (const { purchase, consumable } of r.toFinish) {
      try {
        await this.deps.commerce.finish(purchase, consumable);
      } catch (e) {
        this.deps.crash.recordError(e, { during: 'iap_finish' });
      }
    }
    return r.granted;
  }

  private set(save: EntitlementSave): void {
    this.save = save;
    if (Object.keys(save.owned).length > 0) this.deps.analytics.setUserProperty('is_payer', 'true');
    for (const fn of this.subscribers) fn();
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const run = this.queue.then(work, work);
    this.queue = run.catch(() => undefined);
    return run;
  }
}

/** Re-renders when entitlements change. */
export function useOwned(service: PurchaseService, sku: string): boolean {
  return useSyncExternalStore(service.subscribe, () => service.owns(sku), () => service.owns(sku));
}
