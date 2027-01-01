import { ExpoIapCommerce } from './ExpoIapCommerce';

jest.mock('expo-constants', () => ({ __esModule: true, default: { executionEnvironment: 'standalone' }, ExecutionEnvironment: { StoreClient: 'storeClient' } }));

function fakeIap() {
  let onUpdate: (p: unknown) => void = () => undefined;
  let onError: (e: unknown) => void = () => undefined;
  const iap = {
    initConnection: jest.fn(async () => true),
    fetchProducts: jest.fn(async () => [{ id: 'starter_v1', title: 'Tackle Box Starter', displayPrice: 'S/ 18.90' }, { id: 'other', title: 'x', displayPrice: '$1' }]),
    requestPurchase: jest.fn(async () => null),
    finishTransaction: jest.fn(async () => undefined),
    getAvailablePurchases: jest.fn(async () => []),
    purchaseUpdatedListener: jest.fn((l: (p: unknown) => void) => {
      onUpdate = l;
      return { remove: () => undefined };
    }),
    purchaseErrorListener: jest.fn((l: (e: unknown) => void) => {
      onError = l;
      return { remove: () => undefined };
    }),
  };
  return { iap, emit: (p: unknown) => onUpdate(p), fail: (e: unknown) => onError(e) };
}

const playPurchase = { productId: 'starter_v1', id: 'x', transactionId: 'GPA.1', purchaseToken: 'tok', purchaseState: 'purchased', transactionDate: 5, isAcknowledgedAndroid: false, platform: 'android' };

describe('ExpoIapCommerce', () => {
  it('lists only our products with the store price string as is', async () => {
    const { iap } = fakeIap();
    expect(await new ExpoIapCommerce(iap as never).listProducts()).toEqual([{ sku: 'starter_v1', title: 'Tackle Box Starter', priceLabel: 'S/ 18.90' }]);
  });

  it('resolves a purchase from the listener and acknowledges it with the raw purchase', async () => {
    const { iap, emit } = fakeIap();
    const c = new ExpoIapCommerce(iap as never);
    const pending = c.purchase('starter_v1');
    await new Promise((r) => setImmediate(r));
    emit(playPurchase);
    const outcome = await pending;
    expect(outcome).toEqual({ status: 'purchased', purchase: { sku: 'starter_v1', transactionId: 'GPA.1', purchasedAt: 5, state: 'purchased', needsFinish: true } });
    if (outcome.status === 'purchased') await c.finish(outcome.purchase, false);
    expect(iap.finishTransaction).toHaveBeenCalledWith({ purchase: playPurchase, isConsumable: false });
  });

  it('maps a cancel to cancelled', async () => {
    const { iap, fail } = fakeIap();
    const c = new ExpoIapCommerce(iap as never);
    const pending = c.purchase('starter_v1');
    await new Promise((r) => setImmediate(r));
    fail({ code: 'user-cancelled', message: 'x', productId: 'starter_v1' });
    expect(await pending).toEqual({ status: 'cancelled' });
  });

  it('hands late purchases to onPurchaseUpdate and skips acknowledging acknowledged ones', async () => {
    const { iap, emit } = fakeIap();
    const c = new ExpoIapCommerce(iap as never);
    const seen: unknown[] = [];
    c.onPurchaseUpdate((p) => seen.push(p));
    await c.restore();
    emit({ ...playPurchase, isAcknowledgedAndroid: true });
    expect(seen).toEqual([expect.objectContaining({ sku: 'starter_v1', needsFinish: false })]);
    await c.finish(seen[0] as never, false);
    expect(iap.finishTransaction).not.toHaveBeenCalled();
  });
});
