import type { CommerceRepo, Product, PurchaseOutcome, Sku } from '../../CommerceRepo';

const usd = (n: number) => `$${n.toFixed(2)}`;

/**
 * Spec §6: purchases aren't open yet. `purchase` never charges, never shows a payment form and
 * never grants anything; the UI shows the "Thanks! Purchases aren't open yet" sheet and logs
 * `fake_door_response`. A RevenueCat adapter replaces this when the founder opens payments.
 */
export class FakeDoorCommerce implements CommerceRepo {
  readonly purchasesOpen = false;

  constructor(private readonly prices: { starterUsd: number; passUsd: number; seasonNumber: number }) {}

  async listProducts(): Promise<Product[]> {
    const { starterUsd, passUsd, seasonNumber } = this.prices;
    return [
      { sku: 'starter_v1', title: 'Tackle Box Starter', priceUsd: starterUsd, priceLabel: usd(starterUsd) },
      { sku: `pass_s${seasonNumber}`, title: 'Season Pass', priceUsd: passUsd, priceLabel: usd(passUsd) },
    ];
  }

  async purchase(_sku: Sku): Promise<PurchaseOutcome> {
    return { status: 'fake_door' };
  }
}
