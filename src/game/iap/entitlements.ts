// Entitlement rules for real in-app purchases, pure (no store, no storage). The saved state lives on
// the device; the store's purchase history is the source of truth, so a reinstall re-derives it.
import { iapKind, type IapKind } from '../../config/iapCatalog';
import type { StorePurchase } from '../../data/CommerceRepo';

export interface EntitlementSave {
  /** Non-consumables the player owns: sku → when it was granted (ms). Never removed by the app. */
  owned: Record<string, number>;
  /** Consumable transactions already granted, so a replayed or restored one is never granted twice. */
  grantedTransactions: string[];
}

/** How many consumable transaction ids to keep. Old ones are long consumed by the store. */
export const GRANTED_TX_LIMIT = 200;

export const emptyEntitlements = (): EntitlementSave => ({ owned: {}, grantedTransactions: [] });

/** Looks up a SKU's kind; null for products this build doesn't sell. */
export type KindOf = (sku: string) => IapKind | null;

export interface GrantResult {
  save: EntitlementSave;
  /** This purchase granted something new (for a consumable: give its contents now, once). */
  granted: boolean;
  /** The purchase is ours, paid and recorded: safe to finish (acknowledge / consume) it now. */
  finish: boolean;
  consumable: boolean;
}

/**
 * Applies one store purchase. Only paid (`purchased`) purchases of known products grant. A pending
 * or unknown-state purchase grants nothing and is not finished (Play would refund a finished-but-
 * unpaid one anyway; this keeps it simple). Unknown SKUs are ignored.
 */
export function applyPurchase(save: EntitlementSave, p: StorePurchase, now: number, kindOf: KindOf = iapKind): GrantResult {
  const kind = kindOf(p.sku);
  if (!kind || p.state !== 'purchased') return { save, granted: false, finish: false, consumable: kind === 'consumable' };
  if (kind === 'non_consumable') {
    if (save.owned[p.sku] !== undefined) return { save, granted: false, finish: p.needsFinish, consumable: false };
    return { save: { ...save, owned: { ...save.owned, [p.sku]: now } }, granted: true, finish: p.needsFinish, consumable: false };
  }
  if (save.grantedTransactions.includes(p.transactionId)) return { save, granted: false, finish: true, consumable: true };
  const grantedTransactions = [...save.grantedTransactions, p.transactionId].slice(-GRANTED_TX_LIMIT);
  return { save: { ...save, grantedTransactions }, granted: true, finish: true, consumable: true };
}

export interface RestoreResult {
  save: EntitlementSave;
  /** SKUs newly granted by this restore. */
  granted: string[];
  /** Purchases to finish after the save is written. */
  toFinish: { purchase: StorePurchase; consumable: boolean }[];
}

/** Applies the store's purchase history (`getAvailablePurchases`). Existing grants are kept. */
export function restoreFromHistory(save: EntitlementSave, history: readonly StorePurchase[], now: number, kindOf: KindOf = iapKind): RestoreResult {
  let next = save;
  const granted: string[] = [];
  const toFinish: RestoreResult['toFinish'] = [];
  for (const p of history) {
    const r = applyPurchase(next, p, now, kindOf);
    next = r.save;
    if (r.granted) granted.push(p.sku);
    if (r.finish) toFinish.push({ purchase: p, consumable: r.consumable });
  }
  return { save: next, granted, toFinish };
}

export const isOwned = (save: EntitlementSave, sku: string) => save.owned[sku] !== undefined;

/**
 * Store calls are allowed only when the `purchases_enabled` flag is on and a store exists here.
 * With the flag off, nothing calls the store, offers hide, and what the player owns stays owned.
 */
export const storeCallsAllowed = (flagOn: boolean, storeAvailable: boolean) => flagOn && storeAvailable;

/** Whether to show a buy button for `sku`. */
export const offerVisible = (i: { flagOn: boolean; storeAvailable: boolean; owned: boolean; priceLabel: string | null }) =>
  storeCallsAllowed(i.flagOn, i.storeAvailable) && !i.owned && i.priceLabel !== null;

/** Reads a saved value defensively: a corrupt save starts empty rather than crashing (the store history restores it). */
export function parseEntitlements(raw: string | null): EntitlementSave {
  if (!raw) return emptyEntitlements();
  try {
    const v = JSON.parse(raw) as Partial<EntitlementSave>;
    const owned: Record<string, number> = {};
    if (v && typeof v.owned === 'object' && v.owned !== null) {
      for (const [sku, at] of Object.entries(v.owned)) if (typeof at === 'number' && Number.isFinite(at)) owned[sku] = at;
    }
    const grantedTransactions = Array.isArray(v?.grantedTransactions) ? v.grantedTransactions.filter((t): t is string => typeof t === 'string') : [];
    return { owned, grantedTransactions };
  } catch {
    return emptyEntitlements();
  }
}
