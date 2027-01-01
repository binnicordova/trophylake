import Constants, { ExecutionEnvironment } from 'expo-constants';
import type * as ExpoIap from 'expo-iap';
import { IAP_SKUS } from '../../../config/iapCatalog';
import type { CommerceRepo, Product, PurchaseOutcome, Sku, StorePurchase } from '../../CommerceRepo';

type Purchase = ExpoIap.Purchase;

type Iap = Pick<
  typeof ExpoIap,
  'initConnection' | 'fetchProducts' | 'requestPurchase' | 'finishTransaction' | 'getAvailablePurchases' | 'purchaseUpdatedListener' | 'purchaseErrorListener'
>;

/**
 * Loads expo-iap in store and development builds. Null in Expo Go (no native module) and in a binary
 * built without it, so the app falls back to UnavailableCommerce and hides every offer.
 * The module is required lazily, inside this function, so Expo Go never evaluates it.
 */
export function loadExpoIap(): Iap | null {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-iap') as typeof ExpoIap;
  } catch {
    return null;
  }
}

export function toStorePurchase(p: Purchase): StorePurchase {
  const ack = 'isAcknowledgedAndroid' in p ? p.isAcknowledgedAndroid : undefined;
  const transactionId = ('transactionId' in p && p.transactionId) || p.purchaseToken || p.id;
  return {
    sku: p.productId,
    transactionId,
    purchasedAt: Number.isFinite(p.transactionDate) ? p.transactionDate : Date.now(),
    state: p.purchaseState,
    // Play: finish until acknowledged. StoreKit: always finish (a finished transaction is a no-op).
    needsFinish: ack !== true,
  };
}

type IapError = { code?: string | null; productId?: string | null };

function errorOutcome(e: IapError): PurchaseOutcome {
  switch (String(e.code)) {
    case 'user-cancelled':
      return { status: 'cancelled' };
    case 'already-owned':
      return { status: 'already_owned' };
    case 'deferred-payment':
    case 'pending':
      return { status: 'pending' };
    case 'billing-unavailable':
    case 'iap-not-available':
      return { status: 'unavailable' };
    default:
      return { status: 'failed', reason: String(e.code || 'unknown') };
  }
}

/**
 * How long a `purchase` call waits for the store's answer. The Play sheet can stay open a while, so
 * this is generous; it only keeps a lost event from blocking purchases forever. A result that
 * arrives later goes to `onPurchaseUpdate` and is still granted.
 */
export const PURCHASE_WAIT_MS = 10 * 60_000;

/**
 * Google Play Billing (and StoreKit) through expo-iap. One-time products only: no subscriptions, no
 * server, no account. Purchase results arrive on expo-iap's listeners and are matched to the
 * `purchase` call waiting for that SKU; anything else (a pending payment that clears later) goes to
 * `onPurchaseUpdate` subscribers. Nothing is finished here until the caller has saved the grant.
 */
export class ExpoIapCommerce implements CommerceRepo {
  readonly purchasesOpen = true;
  private connecting: Promise<void> | null = null;
  private waiting = new Map<string, (outcome: PurchaseOutcome) => void>();
  private raw = new Map<string, Purchase>();
  private listeners = new Set<(purchase: StorePurchase) => void>();

  constructor(private readonly iap: Iap) {}

  private connect(): Promise<void> {
    this.connecting ??= (async () => {
      const ok = await this.iap.initConnection();
      if (ok === false) throw new Error('iap_init_failed');
      this.iap.purchaseUpdatedListener((p) => this.onUpdate(p));
      this.iap.purchaseErrorListener((e) => this.onError(e));
    })().catch((e: unknown) => {
      this.connecting = null; // the next call tries again
      throw e;
    });
    return this.connecting;
  }

  private remember(p: Purchase): StorePurchase {
    const sp = toStorePurchase(p);
    this.raw.set(sp.transactionId, p);
    return sp;
  }

  private onUpdate(p: Purchase): void {
    const sp = this.remember(p);
    const resolve = this.waiting.get(sp.sku);
    if (resolve) {
      this.waiting.delete(sp.sku);
      resolve(sp.state === 'purchased' ? { status: 'purchased', purchase: sp } : { status: 'pending' });
      return;
    }
    for (const l of this.listeners) l(sp);
  }

  private onError(e: IapError): void {
    const sku = e.productId ?? (this.waiting.size === 1 ? [...this.waiting.keys()][0] : undefined);
    const resolve = sku ? this.waiting.get(sku) : undefined;
    if (!sku || !resolve) return;
    this.waiting.delete(sku);
    resolve(errorOutcome(e));
  }

  async listProducts(): Promise<Product[]> {
    await this.connect();
    const products = (await this.iap.fetchProducts({ skus: [...IAP_SKUS], type: 'in-app' })) ?? [];
    return products
      .filter((p) => IAP_SKUS.includes(p.id) && typeof p.displayPrice === 'string' && p.displayPrice.length > 0)
      .map((p) => ({ sku: p.id as Sku, title: p.title, priceLabel: p.displayPrice }));
  }

  async purchase(sku: Sku): Promise<PurchaseOutcome> {
    try {
      await this.connect();
    } catch {
      return { status: 'unavailable' };
    }
    if (this.waiting.has(sku)) return { status: 'failed', reason: 'in_progress' };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const result = new Promise<PurchaseOutcome>((resolve) => {
      this.waiting.set(sku, (outcome) => {
        clearTimeout(timer);
        resolve(outcome);
      });
      timer = setTimeout(() => {
        this.waiting.delete(sku);
        resolve({ status: 'failed', reason: 'timeout' });
      }, PURCHASE_WAIT_MS);
    });
    try {
      await this.iap.requestPurchase({ request: { google: { skus: [sku] }, apple: { sku } }, type: 'in-app' });
    } catch (e) {
      this.waiting.get(sku)?.({ status: 'failed', reason: 'request_failed' }); // clears the timer
      this.waiting.delete(sku);
      const err = e as IapError | null;
      return err && typeof err.code === 'string' ? errorOutcome(err) : { status: 'failed', reason: 'request_failed' };
    }
    return result;
  }

  async restore(): Promise<StorePurchase[]> {
    await this.connect();
    const purchases = (await this.iap.getAvailablePurchases()) ?? [];
    return purchases.map((p) => this.remember(p));
  }

  async finish(purchase: StorePurchase, consumable: boolean): Promise<void> {
    if (!purchase.needsFinish && !consumable) return;
    const raw = this.raw.get(purchase.transactionId);
    if (!raw) throw new Error('iap_finish_unknown_purchase');
    await this.connect();
    await this.iap.finishTransaction({ purchase: raw, isConsumable: consumable });
  }

  onPurchaseUpdate(listener: (purchase: StorePurchase) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
