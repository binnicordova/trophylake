/**
 * Persists the player's save (the Zustand store snapshot). The store treats the value as an
 * opaque string, so PlayerRepo adapters never need to know the store's shape.
 */
export interface PlayerRepo {
  load(key: string): Promise<string | null>;
  save(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}
