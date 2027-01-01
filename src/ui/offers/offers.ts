// The offer surfaces' copy and analytics (spec §6 and §7, design §4 screens 06, 10 and 11, §8 copy).
// Every buy button goes through the PurchaseService (Google Play via expo-iap, v1.0.1), which grants
// only paid purchases. The stub repos (Jest, Maestro) still answer `fake_door`, so the "Thanks!"
// sheet opens there: nothing is charged, there's no payment form and nothing is granted.
import type { AnalyticsRepo } from '../../data/AnalyticsRepo';
import type { CommerceRepo, PurchaseOutcome, Sku } from '../../data/CommerceRepo';
import type { CrashRepo } from '../../data/CrashRepo';
import type { PurchaseService } from '../../state/purchases';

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

/** Shop: the Restore button and its result (founder rule: a clear Restore button). */
export const RESTORE_COPY = {
  button: 'Restore purchases',
  busy: 'Restoring…',
  restored: (n: number) => (n === 1 ? 'Restored 1 purchase.' : `Restored ${n} purchases.`),
  nothing: 'Nothing to restore. Purchases you made on this Google account come back here.',
  failed: "Couldn't reach Google Play. Check your connection and try again.",
  owned: (title: string) => `${title} · Owned`,
} as const;

/** What the player sees after a real purchase attempt. Null: no message (cancelled, or the fake door opens). */
export function purchaseMessage(outcome: PurchaseOutcome | null): string | null {
  switch (outcome?.status) {
    case 'purchased':
    case 'already_owned':
      return `Thanks! The ${STARTER_COPY.title} is yours.`;
    case 'pending':
      return "Payment pending. You'll get it as soon as Google Play confirms it.";
    case 'failed':
      if (outcome.reason === 'timeout') return "Google Play hasn't answered yet. If the payment went through, it will show up here.";
      return "The purchase didn't go through. You weren't charged.";
    case 'unavailable':
      return "Purchases aren't available right now.";
    default:
      return null;
  }
}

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
 * "Get it": logs `starter_offer_tapped`, then buys through the PurchaseService when a store is
 * open (purchase, grant, save, finish), or asks CommerceRepo otherwise (`fake_door` on the stub
 * repos). Returns the outcome, or null when the repo threw (recorded to CrashRepo) or a tap is
 * already being handled, so a quick double tap logs one tap and starts one purchase.
 */
export async function tapStarter(
  repos: {
    analytics: Analytics;
    commerce: Pick<CommerceRepo, 'purchase'>;
    crash: Pick<CrashRepo, 'recordError'>;
    purchases?: Pick<PurchaseService, 'storeCallsAllowed' | 'buy'>;
  },
  surface: OfferSurface,
  variant: string,
): Promise<PurchaseOutcome | null> {
  if (starterTapInFlight) return null;
  starterTapInFlight = true;
  repos.analytics.logEvent('starter_offer_tapped', { surface, variant });
  try {
    if (repos.purchases?.storeCallsAllowed) return await repos.purchases.buy(STARTER_SKU, surface);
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
