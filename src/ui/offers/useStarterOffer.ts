import { useEffect, useState } from 'react';
import { resolveEconomy } from '../../config/economy';
import { getRepos } from '../../data';
import { starterHoursLeft, starterPhase, type StarterPhase } from '../../game/offers';
import { purchases, selectLevel, useGameStore, useOwned } from '../../state';
import { STARTER_SKU } from './offers';

export interface StarterOfferState {
  phase: StarterPhase;
  /** Whole hours left in the 72 h window; null outside it. */
  hoursLeft: number | null;
  /** From CommerceRepo, e.g. "$4.99". Null until the product list has loaded. */
  priceLabel: string | null;
  /** `starter_variant`, sent as `offer_variant`. */
  variant: string;
  /** The player owns the Tackle Box Starter (bought or restored): no buy button. */
  owned: boolean;
  /** Show the buy button: in a phase, priced by the store, not owned. */
  visible: boolean;
}

/** The Tackle Box Starter's phase and countdown for the screens that show it (ticks once a minute). */
export function useStarterOffer(): StarterOfferState {
  const completedAt = useGameStore((s) => s.firstSession.completedAt);
  const level = useGameStore(selectLevel);
  const [now, setNow] = useState(() => Date.now());
  const [priceLabel, setPriceLabel] = useState<string | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const owned = useOwned(purchases, STARTER_SKU);
  // With `purchases_enabled` off, a real store is never asked (no price, so the offer hides).
  const storeOff = getRepos().commerce.purchasesOpen && !purchases.storeCallsAllowed;

  useEffect(() => {
    let live = true;
    const { commerce, crash } = getRepos();
    if (storeOff) return;
    commerce
      .listProducts()
      .then((products) => {
        if (live) setPriceLabel(products.find((p) => p.sku === STARTER_SKU)?.priceLabel ?? null);
      })
      .catch((e: unknown) => crash.recordError(e, { during: 'starter_products' }));
    return () => {
      live = false;
    };
  }, [storeOff]);

  const { config } = getRepos();
  const windowHours = resolveEconomy().starterWindowHours;
  const phase = starterPhase({
    enabled: config.get('starter_offer_enabled'),
    triggerLevel: config.get('starter_trigger_level'),
    level,
    completedAt,
    windowHours,
    now,
  });
  return {
    phase,
    hoursLeft: phase === 'window' && completedAt !== null ? starterHoursLeft(completedAt, now, windowHours) : null,
    priceLabel: storeOff ? null : priceLabel,
    variant: config.get('starter_variant'),
    owned,
    visible: phase !== 'hidden' && priceLabel !== null && !owned && !storeOff,
  };
}
