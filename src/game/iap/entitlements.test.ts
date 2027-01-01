import type { StorePurchase } from '../../data/CommerceRepo';
import { applyPurchase, emptyEntitlements, GRANTED_TX_LIMIT, isOwned, offerVisible, parseEntitlements, restoreFromHistory, storeCallsAllowed, type KindOf } from './entitlements';

const p = (over: Partial<StorePurchase> = {}): StorePurchase => ({
  sku: 'starter_v1',
  transactionId: 'GPA.1',
  purchasedAt: 1,
  state: 'purchased',
  needsFinish: true,
  ...over,
});
// A consumable for the duplicate tests (v1.0.1 sells only the non-consumable starter).
const kinds: KindOf = (sku) => (sku === 'starter_v1' ? 'non_consumable' : sku === 'coins_100' ? 'consumable' : null);

describe('applyPurchase', () => {
  it('grants a paid non-consumable once and asks to finish it', () => {
    const r = applyPurchase(emptyEntitlements(), p(), 1000, kinds);
    expect(r).toMatchObject({ granted: true, finish: true, consumable: false });
    expect(isOwned(r.save, 'starter_v1')).toBe(true);
    const again = applyPurchase(r.save, p({ transactionId: 'GPA.2' }), 2000, kinds);
    expect(again.granted).toBe(false);
    expect(again.save).toBe(r.save);
  });

  it('grants nothing and finishes nothing for pending or unknown-state purchases', () => {
    for (const state of ['pending', 'unknown'] as const) {
      const r = applyPurchase(emptyEntitlements(), p({ state }), 1, kinds);
      expect(r).toMatchObject({ granted: false, finish: false });
      expect(isOwned(r.save, 'starter_v1')).toBe(false);
    }
  });

  it('ignores products this build does not sell', () => {
    const r = applyPurchase(emptyEntitlements(), p({ sku: 'mystery' }), 1, kinds);
    expect(r).toMatchObject({ granted: false, finish: false });
    expect(r.save.owned).toEqual({});
  });

  it('does not re-acknowledge an already acknowledged purchase', () => {
    expect(applyPurchase(emptyEntitlements(), p({ needsFinish: false }), 1, kinds)).toMatchObject({ granted: true, finish: false });
  });

  it('grants a consumable exactly once per transaction and always consumes it', () => {
    const first = applyPurchase(emptyEntitlements(), p({ sku: 'coins_100', transactionId: 'T1' }), 1, kinds);
    expect(first).toMatchObject({ granted: true, finish: true, consumable: true });
    const replay = applyPurchase(first.save, p({ sku: 'coins_100', transactionId: 'T1' }), 2, kinds);
    expect(replay).toMatchObject({ granted: false, finish: true, consumable: true });
    const next = applyPurchase(replay.save, p({ sku: 'coins_100', transactionId: 'T2' }), 3, kinds);
    expect(next.granted).toBe(true);
    expect(isOwned(next.save, 'coins_100')).toBe(false);
  });

  it('caps the consumable transaction list', () => {
    let save = emptyEntitlements();
    for (let i = 0; i < GRANTED_TX_LIMIT + 5; i++) save = applyPurchase(save, p({ sku: 'coins_100', transactionId: `T${i}` }), i, kinds).save;
    expect(save.grantedTransactions).toHaveLength(GRANTED_TX_LIMIT);
    expect(save.grantedTransactions.at(-1)).toBe(`T${GRANTED_TX_LIMIT + 4}`);
  });
});

describe('restoreFromHistory', () => {
  it('re-derives ownership after a reinstall (empty save + store history)', () => {
    const r = restoreFromHistory(emptyEntitlements(), [p({ needsFinish: false })], 5, kinds);
    expect(r.granted).toEqual(['starter_v1']);
    expect(r.toFinish).toEqual([]);
    expect(isOwned(r.save, 'starter_v1')).toBe(true);
  });

  it('keeps what is owned when the history is empty (offline, refunds are not revoked on device)', () => {
    const owned = applyPurchase(emptyEntitlements(), p(), 1, kinds).save;
    const r = restoreFromHistory(owned, [], 2, kinds);
    expect(r.save).toBe(owned);
    expect(r.granted).toEqual([]);
  });

  it('finishes unacknowledged purchases and skips pending ones', () => {
    const r = restoreFromHistory(emptyEntitlements(), [p({ transactionId: 'A' }), p({ sku: 'coins_100', transactionId: 'B', state: 'pending' })], 1, kinds);
    expect(r.toFinish.map((f) => f.purchase.transactionId)).toEqual(['A']);
  });

  it('does not grant a consumable twice when it shows up in history again', () => {
    const history = [p({ sku: 'coins_100', transactionId: 'T1' })];
    const once = restoreFromHistory(emptyEntitlements(), history, 1, kinds);
    const twice = restoreFromHistory(once.save, history, 2, kinds);
    expect(once.granted).toEqual(['coins_100']);
    expect(twice.granted).toEqual([]);
  });
});

describe('kill-switch', () => {
  it('no store calls and no offer when purchases_enabled is off; ownership is untouched', () => {
    expect(storeCallsAllowed(false, true)).toBe(false);
    expect(storeCallsAllowed(true, false)).toBe(false);
    expect(storeCallsAllowed(true, true)).toBe(true);
    expect(offerVisible({ flagOn: false, storeAvailable: true, owned: false, priceLabel: '$4.99' })).toBe(false);
    expect(offerVisible({ flagOn: true, storeAvailable: true, owned: true, priceLabel: '$4.99' })).toBe(false);
    expect(offerVisible({ flagOn: true, storeAvailable: true, owned: false, priceLabel: null })).toBe(false);
    expect(offerVisible({ flagOn: true, storeAvailable: true, owned: false, priceLabel: '$4.99' })).toBe(true);
  });
});

describe('parseEntitlements', () => {
  it('reads a save and survives corrupt data', () => {
    expect(parseEntitlements(JSON.stringify({ owned: { starter_v1: 5, bad: 'x' }, grantedTransactions: ['T1', 2] }))).toEqual({ owned: { starter_v1: 5 }, grantedTransactions: ['T1'] });
    expect(parseEntitlements('{not json')).toEqual(emptyEntitlements());
    expect(parseEntitlements(null)).toEqual(emptyEntitlements());
  });
});
