import type { CommerceRepo, Product, PurchaseOutcome, StorePurchase } from '../../CommerceRepo';

/**
 * No store here: Expo Go (no expo-iap native module) or a binary built without it. No products, so
 * every offer stays hidden, and nothing ever calls a store.
 */
export class UnavailableCommerce implements CommerceRepo {
  readonly purchasesOpen = false;

  async listProducts(): Promise<Product[]> {
    return [];
  }

  async purchase(): Promise<PurchaseOutcome> {
    return { status: 'unavailable' };
  }

  async restore(): Promise<StorePurchase[]> {
    return [];
  }

  async finish(): Promise<void> {}

  onPurchaseUpdate(): () => void {
    return () => undefined;
  }
}
