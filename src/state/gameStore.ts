// Game state lives in one Zustand store (spec §9), not in app-wide Context. Per-frame values
// (fps, the reel's line tension, camera orbit) live in refs or module objects, never here.
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { persist, type PersistStorage, type StorageValue } from 'zustand/middleware';
import { ECONOMY, levelForXp, type GearSlot, type Rarity } from '../config/economy';
import type { PlayerRepo } from '../data/PlayerRepo';
import type { DateKey } from '../data/types';

export const SAVE_KEY = 'trophylake.save';
export const SAVE_VERSION = 1;

export interface CatchRecord {
  speciesId: string;
  lengthCm: number;
  weightLb: number;
  rarity: Rarity;
  /** Milliseconds since epoch. */
  at: number;
}

export type ScreenName = 'home' | 'debug' | (string & {});

/** The part of the state that is saved through PlayerRepo. */
export interface SaveData {
  coins: number;
  xp: number;
  gear: Record<GearSlot, number>;
  lastCatch: CatchRecord | null;
  catchesTotal: number;
}

export interface GameState extends SaveData {
  /** Not saved. Set by screens so the debug bridge can report where the player is. */
  screen: ScreenName;
  /** Not saved. A debug override for the Today's Lake seed (`YYYYMMDD`); null means the real UTC date. */
  dateSeedOverride: DateKey | null;
  hydrated: boolean;

  grantCoins(amount: number): void;
  /** Returns false (and changes nothing) when the player can't afford it. */
  spendCoins(amount: number): boolean;
  addXp(amount: number): void;
  recordCatch(record: CatchRecord): void;
  setScreen(screen: ScreenName): void;
  setDateSeedOverride(dateKey: DateKey | null): void;
  resetSave(): void;
}

export const initialSave = (): SaveData => ({
  coins: ECONOMY.startingCoins,
  xp: 0,
  gear: { rod: 0, reel: 0, lure: 0, boat: 0 },
  lastCatch: null,
  catchesTotal: 0,
});

const whole = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

/** A saved counter as a whole number ≥ 0. Missing or non-numeric values give `fallback`. */
const savedCount = (value: unknown, fallback: number) => {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? whole(n) : fallback;
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

export type GameStore = UseBoundStore<StoreApi<GameState>>;

export interface GameStoreOptions {
  /** Called when the save can't be read. The store then runs on the defaults and saves nothing this session. */
  onLoadError?: (error: unknown) => void;
}

export function createGameStore(repo: PlayerRepo, options: GameStoreOptions = {}): GameStore {
  // persist writes on every `set`, so an action that runs before the save has loaded (HomeScreen's
  // setScreen on mount) would put the defaults over it. Writes therefore wait for hydration. After a
  // failed read they stay off for the session, so the save on disk is still there on the next launch.
  let writable = false;

  const storage: PersistStorage<SaveData> = {
    // async, so hydration always finishes after `create` returns (onRehydrateStorage uses useStore).
    getItem: async (key) => {
      const raw = await repo.load(key); // a rejection is a read error: writes stay off
      if (raw === null) return null;
      try {
        return JSON.parse(raw) as StorageValue<SaveData>;
      } catch {
        // A save that isn't JSON can never load. Treat it as no save so the player can save again.
        return null;
      }
    },
    setItem: (key, value) => (writable ? repo.save(key, JSON.stringify(value)) : undefined),
    removeItem: (key) => repo.remove(key),
  };

  const useStore: GameStore = create<GameState>()(
    persist(
      (set, get) => ({
        ...initialSave(),
        screen: 'home',
        dateSeedOverride: null,
        hydrated: false,

        grantCoins: (amount) => set((s) => ({ coins: s.coins + whole(amount) })),
        spendCoins: (amount) => {
          const cost = whole(amount);
          if (get().coins < cost) return false;
          set((s) => ({ coins: s.coins - cost }));
          return true;
        },
        addXp: (amount) => set((s) => ({ xp: s.xp + whole(amount) })),
        recordCatch: (record) => set((s) => ({ lastCatch: record, catchesTotal: s.catchesTotal + 1 })),
        setScreen: (screen) => set({ screen }),
        setDateSeedOverride: (dateKey) => set({ dateSeedOverride: dateKey }),
        resetSave: () => set(initialSave()),
      }),
      {
        name: SAVE_KEY,
        version: SAVE_VERSION,
        storage,
        partialize: (s): SaveData => ({
          coins: s.coins,
          xp: s.xp,
          gear: s.gear,
          lastCatch: s.lastCatch,
          catchesTotal: s.catchesTotal,
        }),
        // A save written with another SAVE_VERSION loads as is, and `merge` fills in and checks the
        // fields. Without a `migrate`, zustand drops any save whose version differs.
        migrate: (persisted) => persisted as SaveData,
        // Fill in fields added after the save was written, so old saves keep loading, and coerce the
        // counters so a corrupt save can't turn coins into a string.
        merge: (persisted, current) => {
          const saved: Record<string, unknown> = isObject(persisted) ? persisted : {};
          const savedGear: Record<string, unknown> = isObject(saved.gear) ? saved.gear : {};
          const gear = { ...current.gear };
          for (const slot of Object.keys(gear) as GearSlot[]) gear[slot] = savedCount(savedGear[slot], gear[slot]);
          return {
            ...current,
            coins: savedCount(saved.coins, current.coins),
            xp: savedCount(saved.xp, current.xp),
            catchesTotal: savedCount(saved.catchesTotal, current.catchesTotal),
            gear,
            lastCatch: isObject(saved.lastCatch) || saved.lastCatch === null ? (saved.lastCatch as CatchRecord | null) : current.lastCatch,
          };
        },
        // Runs once the read settles, on success and on error.
        onRehydrateStorage: () => (_state, error) => {
          writable = !error;
          useStore.setState({ hydrated: true }); // writes the loaded save back, unless the read failed
          if (error) options.onLoadError?.(error);
        },
      },
    ),
  );
  return useStore;
}

/** Player level derived from XP (never stored, so a curve change re-levels everyone consistently). */
export const selectLevel = (s: GameState) => levelForXp(s.xp);
