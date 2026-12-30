// The offer surfaces' copy and analytics (spec §6 and §7, design §4 screens 06, 10 and 11, §8 copy).
// Every buy button goes through CommerceRepo. FakeDoorCommerce answers `fake_door`, so the
// "Thanks!" sheet opens: nothing is charged, there's no payment form and nothing is granted.
import type { AnalyticsRepo } from '../../data/AnalyticsRepo';
import type { CommerceRepo, PurchaseOutcome, Sku } from '../../data/CommerceRepo';
import type { CrashRepo } from '../../data/CrashRepo';

export const STARTER_SKU: Sku = 'starter_v1';

export const STARTER_COPY = {
  title: 'Tackle Box Starter',
  ribbon: 'BEST VALUE',
  looksOnly: 'Looks only · same stats',
  contents: 'Cedar-and-brass rod · 3 painted lures · boat paint · 2 mount styles · "Rookie Angler" card frame',
  notNow: 'Not now',
  get: (price: string) => `Get it · ${price}`,
  chip: (hoursLeft: number) => `Starter offer · ${hoursLeft}h left`,
} as const;

/** Spec §6, verbatim. */
export const FAKE_DOOR_COPY = {
  title: 'Thanks!',
  body: "Purchases aren't open yet; we're finishing them. Want a heads-up when they are?",
  notify: 'Notify me',
  notNow: 'Not now',
  notifiedToast: "Thanks! We'll give you a heads-up right here.",
} as const;

export const SUPPORT_COPY = {
  title: 'Support us (coming soon)',
  body: 'Supporter badges and mounts for players who want to back our small team.',
} as const;

/** Where an offer was seen or tapped. */
export type OfferSurface = 'trophy_card' | 'shop';
/** What the fake-door sheet was opened for. */
export type FakeDoorOffer = typeof STARTER_SKU | 'support_us';
/** `dismissed`: Back or a tap outside the sheet. */
export type FakeDoorResponse = 'notify' | 'not_now' | 'dismissed';

type Analytics = Pick<AnalyticsRepo, 'logEvent' | 'setUserProperty'>;

/** `starter_offer_viewed`, and the `offer_variant` user property the A/B split reads. */
export function logStarterViewed(analytics: Analytics, surface: OfferSurface, variant: string, hoursLeft: number | null): void {
  analytics.setUserProperty('offer_variant', variant);
  analytics.logEvent('starter_offer_viewed', hoursLeft === null ? { surface, variant } : { surface, variant, hours_left: hoursLeft });
}

let starterTapInFlight = false;

/**
 * "Get it": logs `starter_offer_tapped`, then asks CommerceRepo. Returns the outcome (`fake_door`
 * while purchases are closed), or null when the repo threw (recorded to CrashRepo) or a tap is
 * already being handled, so a quick double tap logs one tap and opens one sheet.
 */
export async function tapStarter(
  repos: { analytics: Analytics; commerce: Pick<CommerceRepo, 'purchase'>; crash: Pick<CrashRepo, 'recordError'> },
  surface: OfferSurface,
  variant: string,
): Promise<PurchaseOutcome | null> {
  if (starterTapInFlight) return null;
  starterTapInFlight = true;
  repos.analytics.logEvent('starter_offer_tapped', { surface, variant });
  try {
    return await repos.commerce.purchase(STARTER_SKU);
  } catch (e) {
    repos.crash.recordError(e, { during: 'starter_purchase' });
    return null;
  } finally {
    starterTapInFlight = false;
  }
}

/** The "Support us (coming soon)" card: `offer_viewed` / `offer_tapped`. */
export function logSupportViewed(analytics: Analytics): void {
  analytics.logEvent('offer_viewed', { offer: 'support_us', surface: 'shop' });
}

export function logSupportTapped(analytics: Analytics): void {
  analytics.logEvent('offer_tapped', { offer: 'support_us', surface: 'shop' });
}

/** The player's answer on the "Thanks!" sheet. */
export function logFakeDoorResponse(analytics: Analytics, offer: FakeDoorOffer, surface: OfferSurface, response: FakeDoorResponse): void {
  analytics.logEvent('fake_door_response', { offer, surface, response });
}

/**
 * Per app session bookkeeping, not saved. The starter shows automatically at most once per session
 * (spec §6), and each surface logs its view once per session (the 40 events a day budget).
 * The lake screen calls `reset` when the app goes to the background.
 */
export function createOfferSession() {
  const claimed = new Map<string, string>();
  return {
    /**
     * True the first time `key` is claimed this session. With an `owner` (a screen's `useId`), the same
     * owner keeps getting true, so a screen can ask on every render.
     */
    claim(key: string, owner?: string): boolean {
      const holder = claimed.get(key);
      if (holder === undefined) {
        claimed.set(key, owner ?? '');
        return true;
      }
      return owner !== undefined && holder === owner;
    },
    has: (key: string) => claimed.has(key),
    reset: () => claimed.clear(),
  };
}

export const offerSession = createOfferSession();
