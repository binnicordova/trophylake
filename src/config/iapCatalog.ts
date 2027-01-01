// The real in-app products sold in v1.0.1 (AIN-172 / AIN-174). One place lists them, so the store
// adapter, the entitlement logic and the tests agree. Product ids must match the Play Console
// products exactly. Prices are never set here: the UI shows the store's localized price string.

/**
 * - `non_consumable`: bought once, owned forever, restored from the store's purchase history.
 * - `consumable`: granted once per store transaction, then consumed so it can be bought again.
 */
export type IapKind = 'non_consumable' | 'consumable';

export interface IapProductDef {
  sku: string;
  kind: IapKind;
}

export const IAP_PRODUCTS = [{ sku: 'starter_v1', kind: 'non_consumable' }] as const satisfies readonly IapProductDef[];

export type IapSku = (typeof IAP_PRODUCTS)[number]['sku'];

export const IAP_SKUS: readonly string[] = IAP_PRODUCTS.map((p) => p.sku);

export function iapKind(sku: string): IapKind | null {
  return IAP_PRODUCTS.find((p) => p.sku === sku)?.kind ?? null;
}
