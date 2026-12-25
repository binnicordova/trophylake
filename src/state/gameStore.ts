// Game state lives in one Zustand store (spec §9), not in app-wide Context. Per-frame values
// (fps, the reel's line tension, camera orbit) live in refs or module objects, never here.
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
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

const toStorage = (repo: PlayerRepo): StateStorage => ({
  getItem: (key) => repo.load(key),
  setItem: (key, value) => repo.save(key, value),
  removeItem: (key) => repo.remove(key),
});

const whole = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

export type GameStore = UseBoundStore<StoreApi<GameState>>;

export function createGameStore(repo: PlayerRepo): GameStore {
  const useStore = create<GameState>()(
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
        storage: createJSONStorage(() => toStorage(repo)),
        partialize: (s): SaveData => ({
          coins: s.coins,
          xp: s.xp,
          gear: s.gear,
          lastCatch: s.lastCatch,
          catchesTotal: s.catchesTotal,
        }),
        // Fill in fields added after the save was written, so old saves keep loading.
        merge: (persisted, current) => {
          const saved = (persisted ?? {}) as Partial<SaveData>;
          return { ...current, ...saved, gear: { ...current.gear, ...saved.gear } };
        },
      },
    ),
  );
  const markHydrated = () => useStore.setState({ hydrated: true });
  if (useStore.persist.hasHydrated()) markHydrated();
  else useStore.persist.onFinishHydration(markHydrated);
  return useStore;
}

/** Player level derived from XP (never stored, so a curve change re-levels everyone consistently). */
export const selectLevel = (s: GameState) => levelForXp(s.xp);
