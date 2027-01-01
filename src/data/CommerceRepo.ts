/** Spec §6 SKU ids. */
export type Sku = 'starter_v1' | `palette_${string}` | `props_${string}` | `bundle_s${number}` | `pass_s${number}` | `pass_plus_s${number}` | `supporter_${number}`;

export interface Product {
  sku: Sku;
  title: string;
  /** The store's own localized price string (e.g. "$4.99", "S/ 18.90"). Shown exactly as given. */
  priceLabel: string;
}

/** A purchase from the store, vendor-neutral. Nothing is granted for `pending`. */
export interface StorePurchase {
  sku: string;
  /** Stable per transaction: the order/transaction id, else the purchase token. */
  transactionId: string;
  /** Milliseconds since epoch. */
  purchasedAt: number;
  state: 'purchased' | 'pending' | 'unknown';
  /** The store still waits for finishTransaction (Play: not acknowledged or not consumed yet). */
  needsFinish: boolean;
}

/**
 * - `fake_door`: purchases aren't open (stub repos only). Nothing is charged or granted.
 * - `unavailable`: no store here (Expo Go, purchases switched off, billing unavailable).
 * - `purchased`: paid. The caller grants, saves, then calls `finish`.
 * - `pending`: the payment isn't complete yet (e.g. cash at a shop). Not granted until it completes.
 * - `already_owned`: the store says the player owns it. The caller restores.
 */
export type PurchaseOutcome =
  | { status: 'fake_door' }
  | { status: 'unavailable' }
  | { status: 'purchased'; purchase: StorePurchase }
  | { status: 'pending' }
  | { status: 'cancelled' }
  | { status: 'already_owned' }
  | { status: 'failed'; reason: string };

export interface CommerceRepo {
  /** True when real purchases can be made here (a store build with billing). */
  readonly purchasesOpen: boolean;
  /** Products the store returned. Unknown or unavailable products are left out. */
  listProducts(): Promise<Product[]>;
  purchase(sku: Sku): Promise<PurchaseOutcome>;
  /** The on-device purchase history (`getAvailablePurchases`): what the player owns, plus unfinished transactions. */
  restore(): Promise<StorePurchase[]>;
  /** Acknowledges (non-consumable) or consumes (consumable) a purchase, after it was granted and saved. */
  finish(purchase: StorePurchase, consumable: boolean): Promise<void>;
  /** Purchases that complete outside a `purchase` call (a pending payment that clears later). Returns an unsubscribe. */
  onPurchaseUpdate(listener: (purchase: StorePurchase) => void): () => void;
}
