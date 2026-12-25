/** Spec §6 SKU ids. */
export type Sku = 'starter_v1' | `palette_${string}` | `props_${string}` | `bundle_s${number}` | `pass_s${number}` | `pass_plus_s${number}` | `supporter_${number}`;

export interface Product {
  sku: Sku;
  title: string;
  priceUsd: number;
  /** Display string, e.g. "$4.99". */
  priceLabel: string;
}

/**
 * `fake_door`: purchases aren't open yet. Nothing is charged and nothing is granted (spec §6).
 * `purchased` / `cancelled` / `failed` arrive with a real store adapter later.
 */
export type PurchaseOutcome = { status: 'fake_door' } | { status: 'purchased' } | { status: 'cancelled' } | { status: 'failed'; reason: string };

export interface CommerceRepo {
  readonly purchasesOpen: boolean;
  listProducts(): Promise<Product[]>;
  purchase(sku: Sku): Promise<PurchaseOutcome>;
}
