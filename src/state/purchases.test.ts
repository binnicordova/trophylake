import type { CommerceRepo, PurchaseOutcome, StorePurchase } from '../data/CommerceRepo';
import { MemoryPlayerRepo } from '../data/adapters/stub/stubs';
import { ENTITLEMENTS_KEY, PurchaseService } from './purchases';

const paid = (over: Partial<StorePurchase> = {}): StorePurchase => ({ sku: 'starter_v1', transactionId: 'GPA.1', purchasedAt: 1, state: 'purchased', needsFinish: true, ...over });

function setup(opts: { flag?: boolean; outcome?: PurchaseOutcome; history?: StorePurchase[]; storage?: MemoryPlayerRepo } = {}) {
  const calls: string[] = [];
  const storage = opts.storage ?? new MemoryPlayerRepo();
  const commerce: CommerceRepo = {
    purchasesOpen: true,
    listProducts: async () => [],
    purchase: jest.fn(async (): Promise<PurchaseOutcome> => {
      calls.push('purchase');
      return opts.outcome ?? { status: 'purchased', purchase: paid() };
    }),
    restore: jest.fn(async () => {
      calls.push('restore');
      return opts.history ?? [];
    }),
    finish: jest.fn(async (p: StorePurchase) => {
      calls.push(`finish:${p.transactionId}:saved=${(await storage.load(ENTITLEMENTS_KEY)) !== null}`);
    }),
    onPurchaseUpdate: () => () => undefined,
  };
  const analytics = { logEvent: jest.fn(), setUserProperty: jest.fn() };
  const crash = { recordError: jest.fn() };
  const service = new PurchaseService({ commerce, config: { get: (() => opts.flag ?? true) as never }, storage, analytics, crash, now: () => 42 });
  return { service, commerce, calls, storage, analytics, crash };
}

describe('PurchaseService', () => {
  it('grants, saves, and only then acknowledges a paid purchase', async () => {
    const { service, calls, storage, analytics } = setup();
    expect(await service.buy('starter_v1', 'shop')).toMatchObject({ status: 'purchased' });
    expect(service.owns('starter_v1')).toBe(true);
    expect(calls).toEqual(['purchase', 'finish:GPA.1:saved=true']);
    expect(JSON.parse((await storage.load(ENTITLEMENTS_KEY))!)).toEqual({ owned: { starter_v1: 42 }, grantedTransactions: [] });
    expect(analytics.logEvent).toHaveBeenCalledWith('iap_purchase_result', { sku: 'starter_v1', surface: 'shop', result: 'purchased' });
  });

  it.each<PurchaseOutcome>([{ status: 'pending' }, { status: 'cancelled' }, { status: 'failed', reason: 'x' }])('grants nothing for %o', async (outcome) => {
    const { service, commerce } = setup({ outcome });
    await service.buy('starter_v1', 'shop');
    expect(service.owns('starter_v1')).toBe(false);
    expect(commerce.finish).not.toHaveBeenCalled();
  });

  it('does not acknowledge when the save fails, so the next restore grants it again', async () => {
    const storage = new MemoryPlayerRepo();
    storage.save = () => Promise.reject(new Error('disk full'));
    const { service, commerce, crash } = setup({ storage });
    await service.buy('starter_v1', 'shop');
    expect(commerce.finish).not.toHaveBeenCalled();
    expect(crash.recordError).toHaveBeenCalled();
  });

  it('restores on start after a reinstall and logs it', async () => {
    const { service, analytics } = setup({ history: [paid({ needsFinish: false })] });
    expect(await service.start()).toEqual({ ok: true, granted: ['starter_v1'] });
    expect(service.owns('starter_v1')).toBe(true);
    expect(analytics.logEvent).toHaveBeenCalledWith('iap_restore', { source: 'start', result: 'ok', restored: 1 });
  });

  it('a second device-side purchase of an owned item is refused without a store call', async () => {
    const { service, commerce } = setup({ history: [paid()] });
    await service.start();
    expect(await service.buy('starter_v1', 'shop')).toEqual({ status: 'already_owned' });
    expect(commerce.purchase).not.toHaveBeenCalled();
  });

  it('flag off: no store calls at all, and owned items stay owned', async () => {
    const storage = new MemoryPlayerRepo();
    await storage.save(ENTITLEMENTS_KEY, JSON.stringify({ owned: { starter_v1: 1 }, grantedTransactions: [] }));
    const { service, commerce } = setup({ flag: false, storage });
    expect(service.storeCallsAllowed).toBe(false);
    expect(await service.start()).toEqual({ ok: false, granted: [] });
    expect(await service.buy('starter_v1', 'shop')).toEqual({ status: 'unavailable' });
    expect(await service.restore('button')).toEqual({ ok: false, granted: [] });
    expect(commerce.purchase).not.toHaveBeenCalled();
    expect(commerce.restore).not.toHaveBeenCalled();
    expect(service.owns('starter_v1')).toBe(true);
  });
});
