import type { CommerceRepo, Product, PurchaseOutcome, Sku, StorePurchase } from '../../CommerceRepo';

const usd = (n: number) => `$${n.toFixed(2)}`;

/**
 * Stub repos only (Jest, Maestro, demos): purchases aren't open. `purchase` never charges, never
 * shows a payment form and never grants anything; the UI shows the "Thanks! Purchases aren't open
 * yet" sheet. Store builds use ExpoIapCommerce, and Expo Go uses UnavailableCommerce.
 */
export class FakeDoorCommerce implements CommerceRepo {
  readonly purchasesOpen = false;

  constructor(private readonly prices: { starterUsd: number; passUsd: number; seasonNumber: number }) {}

  async listProducts(): Promise<Product[]> {
    const { starterUsd, passUsd, seasonNumber } = this.prices;
    return [
      { sku: 'starter_v1', title: 'Tackle Box Starter', priceLabel: usd(starterUsd) },
      { sku: `pass_s${seasonNumber}`, title: 'Season Pass', priceLabel: usd(passUsd) },
    ];
  }

  async purchase(_sku: Sku): Promise<PurchaseOutcome> {
    return { status: 'fake_door' };
  }

  async restore(): Promise<StorePurchase[]> {
    return [];
  }

  async finish(): Promise<void> {}

  onPurchaseUpdate(): () => void {
    return () => undefined;
  }
}
