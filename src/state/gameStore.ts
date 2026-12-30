// Game state lives in one Zustand store (spec §9), not in app-wide Context. Per-frame values
// (fps, the reel's line tension, camera orbit) live in refs or module objects, never here.
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { persist, type PersistStorage, type StorageValue } from 'zustand/middleware';
import {
  catchReward,
  ECONOMY,
  levelForXp,
  nextGearCost,
  resolveEconomy,
  type CatchChoice,
  type CatchReward,
  type Economy,
  type GearSlot,
  type Rarity,
} from '../config/economy';
import type { DailyAttempt } from '../data/DailyStatsRepo';
import type { PlayerRepo } from '../data/PlayerRepo';
import type { DateKey } from '../data/types';
import { isFish, type Fish } from '../game/fish';
import { isFirstSessionComplete, isFoundUs, returnBucket, TUTORIAL_STEPS, type FoundUs, type ReturnBucket } from '../game/session';

export const SAVE_KEY = 'trophylake.save';
/**
 * v2 adds the collection and the line gear slot; v3 adds `pendingCatch` (null for older saves); v4
 * adds `firstSession` (tutorial progress and first-open day); v5 adds `todaysLake` and the rest of
 * the first-session progress (fishing sessions, the first Today's Lake attempt, completion).
 * `merge` fills the newer fields in, so older saves keep loading.
 */
export const SAVE_VERSION = 5;

export interface CatchRecord {
  speciesId: string;
  lengthCm: number;
  weightLb: number;
  rarity: Rarity;
  /** Milliseconds since epoch. */
  at: number;
}

/** A fish in the collection. The generated values are stored, so a generator change never alters it. */
export interface KeptFish {
  id: string;
  fish: Fish;
  /** Milliseconds since epoch. */
  keptAt: number;
  /** Mounted on the cabin wall as a trophy. */
  mounted: boolean;
}

/** A landed fish waiting for the player's Keep, Release or Sell. Saved, so a kill or crash on the result screen doesn't lose it. */
export interface PendingCatch {
  fish: Fish;
  /** Milliseconds since epoch. */
  landedAt: number;
}

/** First-session progress (spec §4) and the open days behind `return_visit` (spec §7). */
export interface FirstSessionSave {
  /** UTC day of the first open, `YYYYMMDD`. */
  firstOpenDay: DateKey | null;
  /** UTC day of the latest open, so `return_visit` fires once per day. */
  lastOpenDay: DateKey | null;
  /** Tutorial progress: -1 before `tutorial_begin`, 0 once begun, then 1–5 as each TUTORIAL_STEPS step is done. */
  tutorialStep: number;
  /** When the first trophy was kept and mounted (`first_reward_claimed`). */
  firstRewardAt: number | null;
  /** App sessions with at least one cast. `first_session_complete` needs 2. */
  fishingSessions: number;
  /** When the first Today's Lake attempt ended. */
  firstDailyAttemptAt: number | null;
  /** When `first_session_complete` fired (spec §4). The starter offer and source survey key off it. */
  completedAt: number | null;
  /** When "Where did you find us?" was shown. It shows once ever. */
  surveyShownAt: number | null;
  /** The survey answer (`found_us`); null when skipped or not asked yet. */
  foundUs: FoundUs | null;
}

/** Today's Lake progress for one UTC day (spec §3). Another day starts it fresh: the UTC-midnight reset. */
export interface TodaysLakeSave {
  /** The day these attempts belong to, `YYYYMMDD`. */
  dateKey: DateKey | null;
  /** Finished attempts, in order. */
  attempts: DailyAttempt[];
  /**
   * A cast is out on attempt number `attempts.length` (0-based) and hasn't ended. Saved, so killing
   * the app mid-cast still spends the attempt: the next launch settles it as a miss.
   */
  open: boolean;
}

/** A Today's Lake attempt that just ended. */
export interface FinishedAttempt {
  dateKey: DateKey;
  /** 0-based. */
  index: number;
  attempt: DailyAttempt;
  /** Every attempt of that day so far, this one included. */
  attempts: readonly DailyAttempt[];
}

/** What opening the app on a day means for analytics. */
export interface OpenResult {
  /** The very first open on this device. */
  first: boolean;
  /** The first open of a later day: its `return_visit` bucket. */
  returnBucket: ReturnBucket | null;
}

export type ScreenName = 'home' | 'today' | 'debug' | (string & {});

/** The catch a trophy card is being made for, with the lake's GL snapshot taken on the catch screen. */
export interface CardDraft {
  fish: Fish;
  snapshotUri: string | null;
}

/** What a cast on the lake counts as: free fishing with the player's gear, or a Today's Lake attempt. */
export type LakeMode = 'free' | 'daily';

/** The part of the state that is saved through PlayerRepo. */
export interface SaveData {
  coins: number;
  xp: number;
  gear: Record<GearSlot, number>;
  lastCatch: CatchRecord | null;
  catchesTotal: number;
  collection: KeptFish[];
  pendingCatch: PendingCatch | null;
  firstSession: FirstSessionSave;
  todaysLake: TodaysLakeSave;
}

export interface GameState extends SaveData {
  /** Not saved. Set by screens so the debug bridge can report where the player is. */
  screen: ScreenName;
  /** Not saved. A debug override for the Today's Lake seed (`YYYYMMDD`); null means the real UTC date. */
  dateSeedOverride: DateKey | null;
  /** Not saved. A cast on the lake is a Today's Lake attempt while this is 'daily'. */
  lakeMode: LakeMode;
  /** Not saved. A cast, bite, fight or result card is up: the tab bar hides (design §4). */
  fishingBusy: boolean;
  /** Not saved. The trophy card screen's catch and snapshot. */
  cardDraft: CardDraft | null;
  hydrated: boolean;

  grantCoins(amount: number): void;
  /** Returns false (and changes nothing) when the player can't afford it. */
  spendCoins(amount: number): boolean;
  addXp(amount: number): void;
  /**
   * Lands a fish and applies the player's choice: Keep (collection), Release (goodwill XP) or Sell
   * (coins). Every catch also gives catch XP. Returns null, changing nothing, when Keep is chosen
   * and the collection is full.
   */
  resolveCatch(fish: Fish, choice: CatchChoice, at?: number): CatchReward | null;
  /**
   * The fishing loop landed `fish`: hold it until the player chooses. False (and nothing changes)
   * if another catch is still waiting, so the UI must resolve it before the next cast.
   */
  landCatch(fish: Fish, at?: number): boolean;
  /**
   * Applies the player's choice to the waiting catch, once: a second call (a double tap on Sell)
   * returns null and pays nothing. Keep with a full collection also returns null, and the catch
   * stays waiting so the player can Release or Sell instead.
   */
  resolvePendingCatch(choice: CatchChoice, at?: number): CatchReward | null;
  /** Buys the next tier of `slot` with coins. False (and nothing changes) if maxed or unaffordable. */
  buyGear(slot: GearSlot): boolean;
  /** Mounts a kept fish on the cabin wall. False if it isn't in the collection. */
  mountTrophy(id: string): boolean;
  /** Records an open on UTC day `day`. Only the first open of each day returns a return bucket. */
  recordOpen(day: DateKey): OpenResult;
  /** Moves tutorial progress to `step` (0 = begun, n = TUTORIAL_STEPS[n - 1] done), in order only. False if it isn't the next one. */
  advanceTutorial(step: number): boolean;
  /** Records the first reward once. False if it was already claimed. */
  claimFirstReward(at: number): boolean;
  /** An app session's first cast. Returns the new count. */
  countFishingSession(): number;
  /** Marks the first session complete once all of spec §4 is done. True only the one time it completes. */
  completeFirstSession(at: number): boolean;
  /** Records that the source survey is showing. True only the first time. */
  markSourceSurveyShown(at: number): boolean;
  /** Saves the survey answer. False (and nothing changes) for an unknown value or a second answer. */
  answerSourceSurvey(answer: FoundUs): boolean;
  /**
   * A Today's Lake cast on UTC day `day`: spends the next attempt and returns its 0-based index. Null
   * (and nothing changes) when the day's attempts are used up or another attempt is still open.
   */
  startDailyAttempt(day: DateKey): number | null;
  /** Ends the open attempt with `attempt`. Null when no attempt is open. */
  finishDailyAttempt(attempt: DailyAttempt, at: number): FinishedAttempt | null;
  /** An attempt left open by a killed app ends as a miss. Null when none was open. */
  settleOpenAttempt(at: number): FinishedAttempt | null;
  setScreen(screen: ScreenName): void;
  setDateSeedOverride(dateKey: DateKey | null): void;
  setLakeMode(mode: LakeMode): void;
  setFishingBusy(busy: boolean): void;
  setCardDraft(draft: CardDraft | null): void;
  resetSave(): void;
}

export const initialSave = (): SaveData => ({
  coins: ECONOMY.startingCoins,
  xp: 0,
  gear: { rod: 0, reel: 0, line: 0, lure: 0, boat: 0 },
  lastCatch: null,
  catchesTotal: 0,
  collection: [],
  pendingCatch: null,
  firstSession: {
    firstOpenDay: null,
    lastOpenDay: null,
    tutorialStep: -1,
    firstRewardAt: null,
    fishingSessions: 0,
    firstDailyAttemptAt: null,
    completedAt: null,
    surveyShownAt: null,
    foundUs: null,
  },
  todaysLake: { dateKey: null, attempts: [], open: false },
});

/** Today's Lake attempts on `day`: none when the saved block is for another day (the UTC-midnight reset). */
export function attemptsOn(s: Pick<SaveData, 'todaysLake'>, day: DateKey): { attempts: readonly DailyAttempt[]; open: boolean } {
  const t = s.todaysLake;
  return t.dateKey === day ? { attempts: t.attempts, open: t.open } : { attempts: [], open: false };
}

const DAY_KEY = /^\d{8}$/;
const dayOrNull = (v: unknown): DateKey | null => (typeof v === 'string' && DAY_KEY.test(v) ? v : null);
const timeOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * The saved first-session block, checked. A save from before v4 has none: a player who has already
 * caught a fish is treated as past the tutorial, so nothing tutorial-related fires for them.
 */
function savedFirstSession(value: unknown, catchesTotal: number): FirstSessionSave {
  const done = TUTORIAL_STEPS.length;
  // A save from before v5 has no session count: a player who has caught a fish has fished once.
  const sessionsBefore = catchesTotal > 0 ? 1 : 0;
  if (!isObject(value)) return { ...initialSave().firstSession, tutorialStep: catchesTotal > 0 ? done : -1, fishingSessions: sessionsBefore };
  const step = typeof value.tutorialStep === 'number' && Number.isFinite(value.tutorialStep) ? Math.floor(value.tutorialStep) : -1;
  return {
    firstOpenDay: dayOrNull(value.firstOpenDay),
    lastOpenDay: dayOrNull(value.lastOpenDay),
    tutorialStep: Math.min(done, Math.max(-1, step)),
    firstRewardAt: timeOrNull(value.firstRewardAt),
    fishingSessions: savedCount(value.fishingSessions, sessionsBefore),
    firstDailyAttemptAt: timeOrNull(value.firstDailyAttemptAt),
    completedAt: timeOrNull(value.completedAt),
    surveyShownAt: timeOrNull(value.surveyShownAt),
    foundUs: isFoundUs(value.foundUs) ? value.foundUs : null,
  };
}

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
  /** Economy with remote overrides applied. Defaults to the bundled numbers. */
  economy?: Economy;
}

const ATTEMPT_RESULTS: readonly string[] = ['miss', 'catch', 'trophy'];
const isDailyAttempt = (v: unknown): v is DailyAttempt =>
  isObject(v) && typeof v.result === 'string' && ATTEMPT_RESULTS.includes(v.result) && typeof v.weightTenthsLb === 'number' && Number.isFinite(v.weightTenthsLb);

/** The saved Today's Lake block, checked. Anything malformed starts the day fresh. */
function savedTodaysLake(value: unknown, maxAttempts: number): TodaysLakeSave {
  const dateKey = isObject(value) ? dayOrNull(value.dateKey) : null;
  if (!isObject(value) || dateKey === null || !Array.isArray(value.attempts)) return initialSave().todaysLake;
  const attempts = value.attempts
    .filter(isDailyAttempt)
    .slice(0, maxAttempts)
    .map((a) => ({ result: a.result, weightTenthsLb: whole(a.weightTenthsLb) }));
  return { dateKey, attempts, open: value.open === true && attempts.length < maxAttempts };
}

const isPendingCatch = (v: unknown): v is PendingCatch =>
  isObject(v) && typeof v.landedAt === 'number' && Number.isFinite(v.landedAt) && isFish(v.fish);

const isKeptFish = (v: unknown): v is KeptFish =>
  isObject(v) && typeof v.id === 'string' && v.id.length > 0 && typeof v.keptAt === 'number' && Number.isFinite(v.keptAt) && isFish(v.fish);

/** The saved collection, minus entries that aren't fish, deduplicated by id. */
function savedCollection(value: unknown): KeptFish[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const out: KeptFish[] = [];
  for (const entry of value) {
    if (!isKeptFish(entry) || seen.has(entry.id)) continue;
    seen.add(entry.id);
    out.push({ ...entry, mounted: entry.mounted === true });
  }
  return out;
}

export function createGameStore(repo: PlayerRepo, options: GameStoreOptions = {}): GameStore {
  const economy = options.economy ?? resolveEconomy();

  /** The state change for one resolved catch, or null when Keep finds the collection full. */
  const applyCatch = (s: SaveData, fish: Fish, choice: CatchChoice, at: number) => {
    // Saves never shrink the collection, even past a lowered remote capacity.
    if (choice === 'keep' && s.collection.length >= economy.collectionCapacity) return null;
    const reward = catchReward(fish, choice, economy);
    // The collection length floor keeps ids unique even if a corrupt save reset the counter.
    const n = Math.max(s.catchesTotal, s.collection.length) + 1;
    const record: CatchRecord = { speciesId: fish.speciesId, lengthCm: fish.lengthCm, weightLb: fish.weightLb, rarity: fish.rarity, at };
    const patch: Partial<SaveData> = {
      lastCatch: record,
      catchesTotal: n,
      coins: s.coins + reward.coins,
      xp: s.xp + reward.xp,
      collection: choice === 'keep' ? [...s.collection, { id: `c${n}-${fish.seed}`, fish, keptAt: at, mounted: false }] : s.collection,
    };
    return { patch, reward };
  };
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
        lakeMode: 'free',
        fishingBusy: false,
        cardDraft: null,
        hydrated: false,

        grantCoins: (amount) => set((s) => ({ coins: s.coins + whole(amount) })),
        spendCoins: (amount) => {
          const cost = whole(amount);
          if (get().coins < cost) return false;
          set((s) => ({ coins: s.coins - cost }));
          return true;
        },
        addXp: (amount) => set((s) => ({ xp: s.xp + whole(amount) })),
        resolveCatch: (fish, choice, at = Date.now()) => {
          const applied = applyCatch(get(), fish, choice, at);
          if (!applied) return null;
          set(applied.patch);
          return applied.reward;
        },
        landCatch: (fish, at = Date.now()) => {
          if (get().pendingCatch) return false;
          set({ pendingCatch: { fish, landedAt: at } });
          return true;
        },
        resolvePendingCatch: (choice, at = Date.now()) => {
          const s = get();
          if (!s.pendingCatch) return null;
          const applied = applyCatch(s, s.pendingCatch.fish, choice, at);
          if (!applied) return null;
          // One set: the reward and clearing the catch can't come apart.
          set({ ...applied.patch, pendingCatch: null });
          return applied.reward;
        },
        buyGear: (slot) => {
          const s = get();
          const cost = nextGearCost(slot, s.gear[slot], economy);
          if (cost === undefined || s.coins < cost) return false;
          set({ coins: s.coins - cost, gear: { ...s.gear, [slot]: s.gear[slot] + 1 } });
          return true;
        },
        mountTrophy: (id) => {
          const s = get();
          if (!s.collection.some((k) => k.id === id)) return false;
          set({ collection: s.collection.map((k) => (k.id === id ? { ...k, mounted: true } : k)) });
          return true;
        },
        recordOpen: (day) => {
          const fs = get().firstSession;
          if (!DAY_KEY.test(day) || fs.lastOpenDay === day) return { first: false, returnBucket: null };
          if (fs.firstOpenDay === null) {
            set({ firstSession: { ...fs, firstOpenDay: day, lastOpenDay: day } });
            return { first: true, returnBucket: null };
          }
          set({ firstSession: { ...fs, lastOpenDay: day } });
          return { first: false, returnBucket: returnBucket(fs.firstOpenDay, day) };
        },
        advanceTutorial: (step) => {
          const fs = get().firstSession;
          if (step !== fs.tutorialStep + 1 || step > TUTORIAL_STEPS.length) return false;
          set({ firstSession: { ...fs, tutorialStep: step } });
          return true;
        },
        claimFirstReward: (at) => {
          const fs = get().firstSession;
          if (fs.firstRewardAt !== null) return false;
          set({ firstSession: { ...fs, firstRewardAt: at } });
          return true;
        },
        countFishingSession: () => {
          const fs = get().firstSession;
          const fishingSessions = fs.fishingSessions + 1;
          set({ firstSession: { ...fs, fishingSessions } });
          return fishingSessions;
        },
        completeFirstSession: (at) => {
          const fs = get().firstSession;
          if (fs.completedAt !== null || !isFirstSessionComplete(fs)) return false;
          set({ firstSession: { ...fs, completedAt: at } });
          return true;
        },
        markSourceSurveyShown: (at) => {
          const fs = get().firstSession;
          if (fs.surveyShownAt !== null) return false;
          set({ firstSession: { ...fs, surveyShownAt: at } });
          return true;
        },
        answerSourceSurvey: (answer) => {
          const fs = get().firstSession;
          if (!isFoundUs(answer) || fs.foundUs !== null) return false;
          set({ firstSession: { ...fs, foundUs: answer } });
          return true;
        },
        startDailyAttempt: (day) => {
          if (!DAY_KEY.test(day)) return null;
          const { attempts, open } = attemptsOn(get(), day);
          if (open || attempts.length >= economy.todaysLakeAttempts) return null;
          set({ todaysLake: { dateKey: day, attempts: [...attempts], open: true } });
          return attempts.length;
        },
        finishDailyAttempt: (attempt, at) => {
          const s = get();
          const t = s.todaysLake;
          if (!t.open || t.dateKey === null) return null;
          const clean: DailyAttempt = { result: attempt.result, weightTenthsLb: attempt.result === 'miss' ? 0 : whole(attempt.weightTenthsLb) };
          const attempts = [...t.attempts, clean];
          const fs = s.firstSession;
          set({
            todaysLake: { dateKey: t.dateKey, attempts, open: false },
            firstSession: fs.firstDailyAttemptAt === null ? { ...fs, firstDailyAttemptAt: at } : fs,
          });
          return { dateKey: t.dateKey, index: attempts.length - 1, attempt: clean, attempts };
        },
        settleOpenAttempt: (at) => (get().todaysLake.open ? get().finishDailyAttempt({ result: 'miss', weightTenthsLb: 0 }, at) : null),
        setScreen: (screen) => set({ screen }),
        setDateSeedOverride: (dateKey) => set({ dateSeedOverride: dateKey }),
        setLakeMode: (lakeMode) => set({ lakeMode }),
        setCardDraft: (cardDraft) => set({ cardDraft }),
        setFishingBusy: (fishingBusy) => {
          if (get().fishingBusy !== fishingBusy) set({ fishingBusy });
        },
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
          collection: s.collection,
          pendingCatch: s.pendingCatch,
          firstSession: s.firstSession,
          todaysLake: s.todaysLake,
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
          const catchesTotal = savedCount(saved.catchesTotal, current.catchesTotal);
          for (const slot of Object.keys(gear) as GearSlot[]) gear[slot] = savedCount(savedGear[slot], gear[slot]);
          return {
            ...current,
            coins: savedCount(saved.coins, current.coins),
            xp: savedCount(saved.xp, current.xp),
            catchesTotal,
            gear,
            lastCatch: isObject(saved.lastCatch) || saved.lastCatch === null ? (saved.lastCatch as CatchRecord | null) : current.lastCatch,
            collection: savedCollection(saved.collection) ?? current.collection,
            pendingCatch: isPendingCatch(saved.pendingCatch) ? saved.pendingCatch : null,
            firstSession: savedFirstSession(saved.firstSession, catchesTotal),
            todaysLake: savedTodaysLake(saved.todaysLake, economy.todaysLakeAttempts),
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
