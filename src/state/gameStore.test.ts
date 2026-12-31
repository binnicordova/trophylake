import { MemoryPlayerRepo } from '../data/adapters/stub/stubs';
import { ECONOMY, resolveEconomy } from '../config/economy';
import { createDebugBridge, parseDebugCommand } from '../debug/bridge';
import { generateFish } from '../game/fish';
import { attemptsOn, createGameStore, initialSave, SAVE_KEY, SAVE_VERSION } from './gameStore';

const flush = () => new Promise((r) => setTimeout(r, 0));

/** Keeps every value written, and can fail its reads. */
class RecordingRepo extends MemoryPlayerRepo {
  readonly writes: string[] = [];
  failLoad = false;

  override async load(key: string) {
    if (this.failLoad) throw new Error('read failed');
    return super.load(key);
  }

  override async save(key: string, value: string) {
    this.writes.push(value);
    return super.save(key, value);
  }
}

const SAVED_COINS = 900;
const savedGame = (version = SAVE_VERSION) =>
  JSON.stringify({ state: { ...initialSave(), coins: SAVED_COINS, xp: 40 }, version });

/** A repo that already holds a 900-coin save, with no writes recorded yet. */
const repoWithSave = (version?: number) => {
  const repo = new RecordingRepo();
  repo.data.set(SAVE_KEY, savedGame(version));
  return repo;
};

describe('game store', () => {
  it('starts with the economy defaults and hydrates', async () => {
    const store = createGameStore(new MemoryPlayerRepo());
    await flush();
    expect(store.getState().coins).toBe(ECONOMY.startingCoins);
    expect(store.getState().hydrated).toBe(true);
  });

  it('only spends coins the player has', () => {
    const store = createGameStore(new MemoryPlayerRepo());
    expect(store.getState().spendCoins(ECONOMY.startingCoins + 1)).toBe(false);
    expect(store.getState().coins).toBe(ECONOMY.startingCoins);
    expect(store.getState().spendCoins(20)).toBe(true);
    expect(store.getState().coins).toBe(ECONOMY.startingCoins - 20);
    store.getState().grantCoins(-50);
    expect(store.getState().coins).toBe(ECONOMY.startingCoins - 20);
  });

  it('persists the save through PlayerRepo and restores it', async () => {
    const repo = new MemoryPlayerRepo();
    const a = createGameStore(repo);
    await flush();
    a.getState().grantCoins(100);
    a.getState().setScreen('debug');
    await flush();
    const saved = JSON.parse(repo.data.get(SAVE_KEY) ?? '{}');
    expect(saved.state.coins).toBe(ECONOMY.startingCoins + 100);
    expect(saved.state).not.toHaveProperty('screen');

    const b = createGameStore(repo);
    await flush();
    expect(b.getState().coins).toBe(ECONOMY.startingCoins + 100);
    expect(b.getState().screen).toBe('home');
  });

  it('loads an old save that lacks newer fields', async () => {
    const repo = new MemoryPlayerRepo();
    await repo.save(SAVE_KEY, JSON.stringify({ state: { coins: 7, gear: { rod: 2 } }, version: 1 }));
    const store = createGameStore(repo);
    await flush();
    expect(store.getState().coins).toBe(7);
    expect(store.getState().gear).toEqual({ rod: 2, reel: 0, line: 0, lure: 0, boat: 0 });
    expect(store.getState().catchesTotal).toBe(0);
    expect(store.getState().collection).toEqual([]);
    expect(store.getState().pendingCatch).toBeNull();
  });

  it('loads a v3 save without firstSession: past the tutorial if the player has caught a fish', async () => {
    for (const [catchesTotal, step] of [
      [0, -1],
      [4, 5],
    ] as const) {
      const repo = new MemoryPlayerRepo();
      await repo.save(SAVE_KEY, JSON.stringify({ state: { coins: 7, catchesTotal }, version: 3 }));
      const store = createGameStore(repo);
      await flush();
      expect(store.getState().firstSession).toEqual({
        firstOpenDay: null,
        lastOpenDay: null,
        tutorialStep: step,
        firstRewardAt: null,
        fishingSessions: catchesTotal > 0 ? 1 : 0,
        firstDailyAttemptAt: null,
        completedAt: null,
        surveyShownAt: null,
        foundUs: null,
      });
    }
  });

  it('checks a saved firstSession and clamps the tutorial step', async () => {
    const repo = new MemoryPlayerRepo();
    const firstSession = { firstOpenDay: '2026-12-26', lastOpenDay: '20261227', tutorialStep: 99, firstRewardAt: 'soon', fishingSessions: 2.5, completedAt: 'yes', surveyShownAt: 'now', foundUs: 'billboard' };
    await repo.save(SAVE_KEY, JSON.stringify({ state: { catchesTotal: 1, firstSession }, version: SAVE_VERSION }));
    const store = createGameStore(repo);
    await flush();
    expect(store.getState().firstSession).toEqual({
      firstOpenDay: null,
      lastOpenDay: '20261227',
      tutorialStep: 5,
      firstRewardAt: null,
      fishingSessions: 2,
      firstDailyAttemptAt: null,
      completedAt: null,
      surveyShownAt: null,
      foundUs: null,
    });
  });

  it('shows the source survey once and keeps one answer, across a relaunch', async () => {
    const repo = new MemoryPlayerRepo();
    const store = createGameStore(repo);
    await flush();
    expect(store.getState().markSourceSurveyShown(1000)).toBe(true);
    expect(store.getState().markSourceSurveyShown(2000)).toBe(false);
    expect(store.getState().answerSourceSurvey('nope' as never)).toBe(false);
    expect(store.getState().answerSourceSurvey('friend_link')).toBe(true);
    expect(store.getState().answerSourceSurvey('tiktok')).toBe(false);
    await flush();
    const again = createGameStore(repo);
    await flush();
    expect(again.getState().firstSession).toMatchObject({ surveyShownAt: 1000, foundUs: 'friend_link' });
  });

  it('records opens per UTC day and moves the tutorial forward in order only', () => {
    const store = createGameStore(new MemoryPlayerRepo());
    const s = () => store.getState();
    expect(s().recordOpen('20261226')).toEqual({ first: true, returnBucket: null });
    expect(s().recordOpen('20261226')).toEqual({ first: false, returnBucket: null });
    expect(s().recordOpen('20261227')).toEqual({ first: false, returnBucket: 'd1' });
    expect(s().recordOpen('not-a-day')).toEqual({ first: false, returnBucket: null });
    expect(s().advanceTutorial(2)).toBe(false);
    expect(s().advanceTutorial(0)).toBe(true);
    expect(s().advanceTutorial(0)).toBe(false);
    for (let i = 1; i <= 5; i++) expect(s().advanceTutorial(i)).toBe(true);
    expect(s().advanceTutorial(6)).toBe(false);
    expect(s().claimFirstReward(5)).toBe(true);
    expect(s().claimFirstReward(6)).toBe(false);
    expect(s().firstSession.firstRewardAt).toBe(5);
  });

  it.each([0, SAVE_VERSION + 1])('keeps a save written with version %i', async (version) => {
    const repo = repoWithSave(version);
    const store = createGameStore(repo);
    await flush();
    expect(store.getState()).toMatchObject({ hydrated: true, coins: SAVED_COINS, xp: 40 });
    expect(JSON.parse(repo.data.get(SAVE_KEY)!)).toMatchObject({ state: { coins: SAVED_COINS }, version: SAVE_VERSION });
  });

  it('keeps, releases and sells catches', async () => {
    const store = createGameStore(new MemoryPlayerRepo());
    await flush();
    const fish = generateFish(1, 'bluegill');
    const { resolveCatch } = store.getState();

    expect(resolveCatch(fish, 'sell', 1000)).toEqual({ coins: expect.any(Number), xp: ECONOMY.catchXp });
    expect(store.getState().coins).toBeGreaterThan(ECONOMY.startingCoins);
    expect(store.getState().collection).toHaveLength(0);

    const xpBefore = store.getState().xp;
    resolveCatch(fish, 'release', 2000);
    expect(store.getState().xp).toBeGreaterThan(xpBefore + ECONOMY.catchXp);

    resolveCatch(fish, 'keep', 3000);
    const kept = store.getState().collection;
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ fish, keptAt: 3000, mounted: false });
    expect(store.getState()).toMatchObject({ catchesTotal: 3, lastCatch: { speciesId: 'bluegill', weightLb: fish.weightLb, at: 3000 } });

    expect(store.getState().mountTrophy('nope')).toBe(false);
    expect(store.getState().mountTrophy(kept[0]!.id)).toBe(true);
    expect(store.getState().collection[0]!.mounted).toBe(true);
  });

  it('refuses Keep when the collection is full', async () => {
    // Remote config can't go below 100 (economy RULES); the store itself still honours any capacity.
    const economy = { ...resolveEconomy(), collectionCapacity: 1 };
    const store = createGameStore(new MemoryPlayerRepo(), { economy });
    await flush();
    const fish = generateFish(2, 'yellow_perch');
    expect(store.getState().resolveCatch(fish, 'keep')).not.toBeNull();
    expect(store.getState().resolveCatch(fish, 'keep')).toBeNull();
    expect(store.getState()).toMatchObject({ catchesTotal: 1 });
    expect(store.getState().resolveCatch(fish, 'sell')).not.toBeNull();
  });

  it('buys gear with coins only, up to the top tier', async () => {
    const store = createGameStore(new MemoryPlayerRepo());
    await flush();
    expect(store.getState().buyGear('line')).toBe(false); // 50 coins < 120
    store.getState().grantCoins(1_000_000);
    const before = store.getState().coins;
    expect(store.getState().buyGear('line')).toBe(true);
    expect(store.getState().gear.line).toBe(1);
    expect(store.getState().coins).toBe(before - ECONOMY.gearTierCosts[1]!);
    for (let i = 0; i < 10; i += 1) store.getState().buyGear('line');
    expect(store.getState().gear.line).toBe(ECONOMY.gearTierCosts.length - 1);
  });

  it('collection, coins and gear survive a relaunch', async () => {
    const repo = new MemoryPlayerRepo();
    const a = createGameStore(repo);
    await flush();
    a.getState().grantCoins(500);
    a.getState().buyGear('boat');
    a.getState().resolveCatch(generateFish(3, 'rainbow_trout'), 'keep', 42);
    await flush();

    const b = createGameStore(repo); // a fresh launch reading the same storage
    await flush();
    expect(b.getState().gear.boat).toBe(1);
    expect(b.getState().coins).toBe(a.getState().coins);
    expect(b.getState().collection).toEqual(a.getState().collection);
  });

  it('drops saved collection entries that are not fish', async () => {
    const repo = new MemoryPlayerRepo();
    const good = { id: 'c1-3', fish: generateFish(3, 'bluegill'), keptAt: 1, mounted: 'yes' };
    const state = { ...initialSave(), collection: [good, { id: 'c2' }, 'fish', good] };
    await repo.save(SAVE_KEY, JSON.stringify({ state, version: SAVE_VERSION }));
    const store = createGameStore(repo);
    await flush();
    expect(store.getState().collection).toEqual([{ ...good, mounted: false }]);
  });

  it('drops kept fish with broken fields, and keeps unknown species for an OTA rollback', async () => {
    const repo = new MemoryPlayerRepo();
    const fish = generateFish(5, 'bluegill');
    const entry = (id: string, f: unknown, keptAt: unknown = 1) => ({ id, fish: f, keptAt, mounted: false });
    const future = entry('c3', { ...fish, speciesId: 'future_species' });
    const state = {
      ...initialSave(),
      collection: [
        entry('c1', { speciesId: 'not_a_species', weightLb: -5, lengthCm: 0, genes: {} }),
        entry('c2', { ...fish, genes: { ...fish.genes, colors: 7 } }),
        entry('c4', { ...fish, rarity: 'mythic' }),
        entry('c5', fish, -Infinity),
        entry('c6', { ...fish, genes: { ...fish.genes, colors: { ...fish.genes.colors, fin: 'red' } } }),
        entry('c7', { ...fish, sizeQuantile: 1.5 }),
        future,
      ],
    };
    await repo.save(SAVE_KEY, JSON.stringify({ state, version: SAVE_VERSION }));
    const store = createGameStore(repo);
    await flush();
    expect(store.getState().collection).toEqual([future]);
  });

  it('never repeats a kept-fish id when a corrupt save reset the catch counter', async () => {
    const repo = new MemoryPlayerRepo();
    const fish = generateFish(9, 'bluegill');
    const state = { ...initialSave(), catchesTotal: 0, collection: [{ id: `c1-${fish.seed}`, fish, keptAt: 1, mounted: false }] };
    await repo.save(SAVE_KEY, JSON.stringify({ state, version: SAVE_VERSION }));
    const store = createGameStore(repo);
    await flush();
    store.getState().resolveCatch(fish, 'keep', 2);
    const ids = store.getState().collection.map((k) => k.id);
    expect(new Set(ids).size).toBe(2);
  });

  it('holds a landed fish until the player chooses, and pays only once', async () => {
    const store = createGameStore(new MemoryPlayerRepo());
    await flush();
    const fish = generateFish(12, 'bluegill');
    const other = generateFish(13, 'bluegill');
    expect(store.getState().resolvePendingCatch('sell')).toBeNull();
    expect(store.getState().landCatch(fish, 100)).toBe(true);
    expect(store.getState().landCatch(other, 101)).toBe(false);
    expect(store.getState().pendingCatch).toEqual({ fish, landedAt: 100 });
    const coins = store.getState().coins;
    const reward = store.getState().resolvePendingCatch('sell', 200);
    expect(reward?.coins).toBeGreaterThan(0);
    // A double tap on Sell: nothing more.
    expect(store.getState().resolvePendingCatch('sell', 201)).toBeNull();
    expect(store.getState()).toMatchObject({ coins: coins + (reward?.coins ?? 0), catchesTotal: 1, pendingCatch: null });
  });

  it('keeps the catch waiting when Keep finds the collection full', async () => {
    const economy = { ...resolveEconomy(), collectionCapacity: 0 };
    const store = createGameStore(new MemoryPlayerRepo(), { economy });
    await flush();
    store.getState().landCatch(generateFish(14, 'yellow_perch'), 1);
    expect(store.getState().resolvePendingCatch('keep')).toBeNull();
    expect(store.getState().pendingCatch).not.toBeNull();
    expect(store.getState().resolvePendingCatch('release')).not.toBeNull();
    expect(store.getState().pendingCatch).toBeNull();
  });

  it('a waiting catch survives a relaunch, and a broken one is dropped', async () => {
    const repo = new MemoryPlayerRepo();
    const first = createGameStore(repo);
    await flush();
    const fish = generateFish(15, 'rainbow_trout');
    first.getState().landCatch(fish, 5);
    await flush();
    const relaunched = createGameStore(repo);
    await flush();
    expect(relaunched.getState().pendingCatch).toEqual({ fish, landedAt: 5 });

    const broken = new MemoryPlayerRepo();
    const state = { ...initialSave(), pendingCatch: { fish: { ...fish, genes: {} }, landedAt: 5 } };
    await broken.save(SAVE_KEY, JSON.stringify({ state, version: SAVE_VERSION }));
    const store = createGameStore(broken);
    await flush();
    expect(store.getState().pendingCatch).toBeNull();
  });

  it('writes nothing until the save has loaded', async () => {
    const repo = repoWithSave();
    const store = createGameStore(repo);
    store.getState().setScreen('home'); // what HomeScreen does on mount
    expect(store.getState().hydrated).toBe(false);
    expect(repo.writes).toEqual([]);

    await flush();
    expect(store.getState()).toMatchObject({ hydrated: true, coins: SAVED_COINS });
    expect(repo.writes.length).toBeGreaterThan(0);
    for (const write of repo.writes) expect(JSON.parse(write).state.coins).toBe(SAVED_COINS); // never the defaults
  });

  it('hydrates after a failed read and leaves the save on disk alone', async () => {
    const repo = repoWithSave();
    repo.failLoad = true;
    const onLoadError = jest.fn();
    const store = createGameStore(repo, { onLoadError });
    await flush();
    expect(store.getState().hydrated).toBe(true);
    expect(onLoadError).toHaveBeenCalledWith(expect.objectContaining({ message: 'read failed' }));

    store.getState().grantCoins(10);
    await flush();
    expect(repo.writes).toEqual([]);
    expect(repo.data.get(SAVE_KEY)).toBe(savedGame());
  });

  it('starts fresh, and saves again, when the save is not JSON', async () => {
    const repo = new RecordingRepo();
    repo.data.set(SAVE_KEY, '{"state":{"coins":9');
    const store = createGameStore(repo);
    await flush();
    expect(store.getState()).toMatchObject({ hydrated: true, coins: ECONOMY.startingCoins });
    store.getState().grantCoins(10);
    await flush();
    expect(JSON.parse(repo.data.get(SAVE_KEY)!).state.coins).toBe(ECONOMY.startingCoins + 10);
  });

  it('coerces saved counters to whole numbers', async () => {
    const repo = new MemoryPlayerRepo();
    const state = { coins: '7', xp: -5, catchesTotal: 'lots', gear: { rod: 2.7, reel: null }, lastCatch: 'fish' };
    await repo.save(SAVE_KEY, JSON.stringify({ state, version: SAVE_VERSION }));
    const store = createGameStore(repo);
    await flush();
    expect(store.getState()).toMatchObject({ coins: 7, xp: 0, catchesTotal: 0, lastCatch: null });
    expect(store.getState().gear).toEqual({ rod: 2, reel: 0, line: 0, lure: 0, boat: 0 });
    store.getState().grantCoins(3);
    expect(store.getState().coins).toBe(10);
  });
});

describe("game store: Today's Lake", () => {
  const DAY = '20270118';
  const catchOf = (tenths: number) => ({ result: 'catch' as const, weightTenthsLb: tenths });

  it('spends one attempt per cast, 5 a day, and only one at a time', () => {
    const store = createGameStore(new MemoryPlayerRepo());
    const s = () => store.getState();
    for (let i = 0; i < ECONOMY.todaysLakeAttempts; i++) {
      expect(s().startDailyAttempt(DAY)).toBe(i);
      expect(s().startDailyAttempt(DAY)).toBeNull(); // the cast is still out
      expect(s().finishDailyAttempt(catchOf(10 + i), 1)?.index).toBe(i);
    }
    expect(s().startDailyAttempt(DAY)).toBeNull();
    expect(s().finishDailyAttempt(catchOf(99), 1)).toBeNull();
    expect(attemptsOn(s(), DAY).attempts.map((a) => a.weightTenthsLb)).toEqual([10, 11, 12, 13, 14]);
    expect(s().startDailyAttempt('not-a-day')).toBeNull();
  });

  it('resets at UTC midnight: a new day starts with all 5 attempts', () => {
    const store = createGameStore(new MemoryPlayerRepo());
    const s = () => store.getState();
    for (let i = 0; i < ECONOMY.todaysLakeAttempts; i++) {
      s().startDailyAttempt(DAY);
      s().finishDailyAttempt({ result: 'miss', weightTenthsLb: 0 }, 1);
    }
    expect(attemptsOn(s(), '20270119')).toEqual({ attempts: [], open: false });
    expect(s().startDailyAttempt('20270119')).toBe(0);
    expect(s().todaysLake.dateKey).toBe('20270119');
  });

  it('an attempt cast before midnight ends on the day it started', () => {
    const store = createGameStore(new MemoryPlayerRepo());
    store.getState().startDailyAttempt(DAY);
    const done = store.getState().finishDailyAttempt(catchOf(42), 1);
    expect(done).toMatchObject({ dateKey: DAY, index: 0, attempt: catchOf(42) });
  });

  it('records the first attempt for the first session, once', () => {
    const store = createGameStore(new MemoryPlayerRepo());
    store.getState().startDailyAttempt(DAY);
    store.getState().finishDailyAttempt({ result: 'miss', weightTenthsLb: 7 }, 500);
    store.getState().startDailyAttempt(DAY);
    store.getState().finishDailyAttempt(catchOf(3), 900);
    expect(store.getState().firstSession.firstDailyAttemptAt).toBe(500);
    expect(store.getState().todaysLake.attempts[0]).toEqual({ result: 'miss', weightTenthsLb: 0 });
  });

  it('an attempt open when the app was killed survives the relaunch and settles as a miss', async () => {
    const repo = new MemoryPlayerRepo();
    const a = createGameStore(repo);
    await flush();
    a.getState().startDailyAttempt(DAY);
    a.getState().finishDailyAttempt(catchOf(31), 1);
    a.getState().startDailyAttempt(DAY);
    await flush();

    const b = createGameStore(repo);
    await flush();
    expect(b.getState().todaysLake).toEqual({ dateKey: DAY, attempts: [catchOf(31)], open: true });
    expect(b.getState().settleOpenAttempt(2)).toMatchObject({ index: 1, attempt: { result: 'miss', weightTenthsLb: 0 } });
    expect(b.getState().settleOpenAttempt(3)).toBeNull();
    expect(b.getState().startDailyAttempt(DAY)).toBe(2);
  });

  it('checks a saved Today\'s Lake block', async () => {
    const repo = new MemoryPlayerRepo();
    const attempts = [catchOf(31.6), { result: 'jackpot', weightTenthsLb: 1 }, 'x', catchOf(12), catchOf(13), catchOf(14), catchOf(15), catchOf(16)];
    await repo.save(SAVE_KEY, JSON.stringify({ state: { todaysLake: { dateKey: DAY, attempts, open: true } }, version: SAVE_VERSION }));
    const store = createGameStore(repo);
    await flush();
    expect(store.getState().todaysLake).toEqual({
      dateKey: DAY,
      attempts: [catchOf(31), catchOf(12), catchOf(13), catchOf(14), catchOf(15)],
      open: false, // 5 attempts used: nothing can be open
    });

    for (const broken of [null, 'today', { dateKey: '2027-01-18', attempts: [] }, { dateKey: DAY, attempts: 'none' }]) {
      await repo.save(SAVE_KEY, JSON.stringify({ state: { todaysLake: broken }, version: 4 }));
      const s = createGameStore(repo);
      await flush();
      expect(s.getState().todaysLake).toEqual(initialSave().todaysLake);
    }
  });

  it('completes the first session once, only after all of spec §4', () => {
    const store = createGameStore(new MemoryPlayerRepo());
    const s = () => store.getState();
    expect(s().completeFirstSession(1)).toBe(false);
    for (let i = 0; i <= 5; i++) s().advanceTutorial(i);
    s().claimFirstReward(1);
    s().countFishingSession();
    s().startDailyAttempt(DAY);
    s().finishDailyAttempt({ result: 'miss', weightTenthsLb: 0 }, 2);
    expect(s().completeFirstSession(3)).toBe(false); // one fishing session so far
    expect(s().countFishingSession()).toBe(2);
    expect(s().completeFirstSession(4)).toBe(true);
    expect(s().completeFirstSession(5)).toBe(false);
    expect(s().firstSession.completedAt).toBe(4);
  });
});

describe('debug bridge', () => {
  const setup = async (enabled = true) => {
    const store = createGameStore(new MemoryPlayerRepo());
    const bridge = createDebugBridge({ store, enabled: () => enabled, now: () => new Date('2027-01-18T10:00:00Z') });
    await flush();
    return { store, bridge };
  };

  it('refuses to grant coins before the save has loaded', async () => {
    const repo = repoWithSave();
    const store = createGameStore(repo);
    const bridge = createDebugBridge({ store, enabled: () => true });
    expect(bridge.run({ type: 'grant_coins', amount: 500 })).toEqual({ ok: false, error: 'save not loaded' });
    await flush();
    expect(bridge.run({ type: 'grant_coins', amount: 500 })).toEqual({ ok: true });
    expect(store.getState().coins).toBe(SAVED_COINS + 500);
  });

  it('turns the auto_reel and auto_hook bots off while the bridge is disabled', async () => {
    let enabled = true;
    const bridge = createDebugBridge({ store: createGameStore(new MemoryPlayerRepo()), enabled: () => enabled });
    await flush();
    expect(bridge.run({ type: 'auto_reel', on: true })).toEqual({ ok: true });
    expect(bridge.run({ type: 'auto_hook', on: true })).toEqual({ ok: true });
    expect(bridge.autoReel()).toBe(true);
    expect(bridge.autoHook()).toBe(true);
    enabled = false;
    expect(bridge.autoReel()).toBe(false);
    expect(bridge.autoHook()).toBe(false);
  });

  it('parses deep-link commands', () => {
    expect(parseDebugCommand({ cmd: 'grant_coins', amount: '500' })).toEqual({ type: 'grant_coins', amount: 500 });
    expect(parseDebugCommand({ cmd: 'grant_coins', amount: '-5' })).toBeNull();
    expect(parseDebugCommand({ cmd: 'set_date_seed', date: '20270201' })).toEqual({ type: 'set_date_seed', dateKey: '20270201' });
    expect(parseDebugCommand({ cmd: 'set_date_seed', date: 'today' })).toEqual({ type: 'set_date_seed', dateKey: null });
    expect(parseDebugCommand({ cmd: 'set_date_seed', date: '2027-02-01' })).toBeNull();
    expect(parseDebugCommand({ cmd: 'force_bite' })).toEqual({ type: 'force_bite' });
    expect(parseDebugCommand({ cmd: 'auto_reel' })).toEqual({ type: 'auto_reel', on: true });
    expect(parseDebugCommand({ cmd: 'auto_reel', on: '0' })).toEqual({ type: 'auto_reel', on: false });
    expect(parseDebugCommand({ cmd: 'auto_hook' })).toEqual({ type: 'auto_hook', on: true });
    expect(parseDebugCommand({ cmd: 'auto_hook', on: 'false' })).toEqual({ type: 'auto_hook', on: false });
    expect(parseDebugCommand({ cmd: 'first_session_done' })).toEqual({ type: 'first_session_done' });
    expect(parseDebugCommand({ cmd: 'rm -rf' })).toBeNull();
  });

  it('first_session_done opens the starter window now, once', async () => {
    const { bridge, store } = await setup();
    expect(store.getState().firstSession.completedAt).toBeNull();
    expect(bridge.run({ type: 'first_session_done' })).toEqual({ ok: true });
    const at = new Date('2027-01-18T10:00:00Z').getTime();
    expect(store.getState().firstSession.completedAt).toBe(at);
    store.setState({ firstSession: { ...store.getState().firstSession, completedAt: at - 1000 } });
    bridge.run({ type: 'first_session_done' });
    expect(store.getState().firstSession.completedAt).toBe(at - 1000);
  });

  it('reports state and runs commands', async () => {
    const { bridge } = await setup();
    bridge.setFpsSource(() => 59.6);
    expect(bridge.run({ type: 'grant_coins', amount: 500 })).toEqual({ ok: true });
    expect(bridge.run({ type: 'set_date_seed', dateKey: '20270201' })).toEqual({ ok: true });
    expect(bridge.snapshot()).toMatchObject({ coins: ECONOMY.startingCoins + 500, fps: 60, dateKey: '20270201', screen: 'home' });
    bridge.run({ type: 'set_date_seed', dateKey: null });
    expect(bridge.dateKey()).toBe('20270118');
  });

  it('force bite reaches the fishing loop when a line is in the water', async () => {
    const { bridge } = await setup();
    expect(bridge.run({ type: 'force_bite' })).toEqual({ ok: false, error: 'no line in the water' });
    const bite = jest.fn();
    const off = bridge.onForceBite(bite);
    expect(bridge.run({ type: 'force_bite' })).toEqual({ ok: true });
    expect(bite).toHaveBeenCalledTimes(1);
    off();
  });

  it('does nothing when the bridge is off', async () => {
    const { bridge, store } = await setup(false);
    expect(bridge.run({ type: 'grant_coins', amount: 500 })).toEqual({ ok: false, error: 'debug bridge is off' });
    expect(store.getState().coins).toBe(ECONOMY.startingCoins);
  });
});
