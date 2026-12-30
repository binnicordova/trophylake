import { BufferedAnalyticsRepo } from '../../data/adapters/shared/BufferedAnalyticsRepo';
import { BufferedCrashRepo } from '../../data/adapters/shared/BufferedCrashRepo';
import { FakeDoorCommerce } from '../../data/adapters/shared/FakeDoorCommerce';
import { createStubRepos } from '../../data/repos';
import {
  createOfferSession,
  FAKE_DOOR_COPY,
  logFakeDoorResponse,
  logStarterViewed,
  logSupportTapped,
  logSupportViewed,
  STARTER_COPY,
  tapStarter,
} from './offers';

const events = (a: BufferedAnalyticsRepo) =>
  [...a.recent()]
    .reverse()
    .filter((e) => !e.name.startsWith('user_property:'))
    .map((e) => [e.name, e.params]);

describe('offer copy', () => {
  it('uses the spec §6 sheet copy verbatim', () => {
    expect(FAKE_DOOR_COPY.title).toBe('Thanks!');
    expect(FAKE_DOOR_COPY.body).toBe("Purchases aren't open yet; we're finishing them. Want a heads-up when they are?");
    expect([FAKE_DOOR_COPY.notify, FAKE_DOOR_COPY.notNow]).toEqual(['Notify me', 'Not now']);
  });

  it('formats the price button and the countdown chip like design §8', () => {
    expect(STARTER_COPY.get('$4.99')).toBe('Get it · $4.99');
    expect(STARTER_COPY.chip(71)).toBe('Starter offer · 71h left');
  });
});

describe('starter fake door analytics', () => {
  it('logs starter_offer_viewed with the surface, variant and hours left, and sets offer_variant', () => {
    const analytics = new BufferedAnalyticsRepo();
    const setProp = jest.spyOn(analytics, 'setUserProperty');
    logStarterViewed(analytics, 'trophy_card', 'a', 71);
    logStarterViewed(analytics, 'shop', 'a', null);
    expect(events(analytics)).toEqual([
      ['starter_offer_viewed', { surface: 'trophy_card', variant: 'a', hours_left: 71 }],
      ['starter_offer_viewed', { surface: 'shop', variant: 'a' }],
    ]);
    expect(setProp).toHaveBeenCalledWith('offer_variant', 'a');
  });

  it('routes "Get it" through CommerceRepo: FakeDoorCommerce charges and grants nothing', async () => {
    const analytics = new BufferedAnalyticsRepo();
    const commerce = new FakeDoorCommerce({ starterUsd: 4.99, passUsd: 4.99, seasonNumber: 1 });
    const purchase = jest.spyOn(commerce, 'purchase');
    const outcome = await tapStarter({ analytics, commerce, crash: new BufferedCrashRepo() }, 'shop', 'a');
    expect(outcome).toEqual({ status: 'fake_door' });
    expect(purchase).toHaveBeenCalledWith('starter_v1');
    expect(events(analytics)).toEqual([['starter_offer_tapped', { surface: 'shop', variant: 'a' }]]);
  });

  it('records a CommerceRepo error and returns null', async () => {
    const analytics = new BufferedAnalyticsRepo();
    const crash = new BufferedCrashRepo();
    const commerce = { purchase: () => Promise.reject(new Error('store down')) };
    expect(await tapStarter({ analytics, commerce, crash }, 'trophy_card', 'b')).toBeNull();
    expect(crash.recent()[0]?.params).toMatchObject({ during: 'starter_purchase' });
  });

  it('ignores a second tap while the first is in flight (one event, one sheet)', async () => {
    const analytics = new BufferedAnalyticsRepo();
    const commerce = new FakeDoorCommerce({ starterUsd: 4.99, passUsd: 4.99, seasonNumber: 1 });
    const repos = { analytics, commerce, crash: new BufferedCrashRepo() };
    const [first, second] = await Promise.all([tapStarter(repos, 'shop', 'a'), tapStarter(repos, 'shop', 'a')]);
    expect(first).toEqual({ status: 'fake_door' });
    expect(second).toBeNull();
    expect(events(analytics)).toHaveLength(1);
    // Once the first tap is handled, the next one goes through again.
    expect(await tapStarter(repos, 'shop', 'a')).toEqual({ status: 'fake_door' });
  });

  it('logs the sheet answer as fake_door_response', () => {
    const analytics = new BufferedAnalyticsRepo();
    logFakeDoorResponse(analytics, 'starter_v1', 'trophy_card', 'notify');
    logFakeDoorResponse(analytics, 'support_us', 'shop', 'dismissed');
    expect(events(analytics)).toEqual([
      ['fake_door_response', { offer: 'starter_v1', surface: 'trophy_card', response: 'notify' }],
      ['fake_door_response', { offer: 'support_us', surface: 'shop', response: 'dismissed' }],
    ]);
  });

  it('logs offer_viewed and offer_tapped for the "Support us (coming soon)" card', () => {
    const analytics = new BufferedAnalyticsRepo();
    logSupportViewed(analytics);
    logSupportTapped(analytics);
    expect(events(analytics)).toEqual([
      ['offer_viewed', { offer: 'support_us', surface: 'shop' }],
      ['offer_tapped', { offer: 'support_us', surface: 'shop' }],
    ]);
  });

  it('the app wires FakeDoorCommerce with the starter_price_usd config', async () => {
    const { commerce } = createStubRepos({ starter_price_usd: 3.99 });
    expect(commerce.purchasesOpen).toBe(false);
    const starter = (await commerce.listProducts()).find((p) => p.sku === 'starter_v1');
    expect(starter).toMatchObject({ title: 'Tackle Box Starter', priceLabel: '$3.99' });
  });
});

describe('offerSession', () => {
  it('claims each key once per session until reset', () => {
    const s = createOfferSession();
    expect(s.claim('starter_auto')).toBe(true);
    expect(s.claim('starter_auto')).toBe(false);
    expect(s.has('starter_auto')).toBe(true);
    s.reset();
    expect(s.claim('starter_auto')).toBe(true);
  });

  it('keeps answering true for the owner that claimed a key, and false for anyone else', () => {
    const s = createOfferSession();
    expect(s.claim('starter_auto', 'card-1')).toBe(true);
    expect(s.claim('starter_auto', 'card-1')).toBe(true);
    expect(s.claim('starter_auto', 'card-2')).toBe(false);
    expect(s.claim('starter_auto')).toBe(false);
  });
});
