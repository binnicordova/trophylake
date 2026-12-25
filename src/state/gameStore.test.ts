import { MemoryPlayerRepo } from '../data/adapters/stub/stubs';
import { ECONOMY } from '../config/economy';
import { createDebugBridge, parseDebugCommand } from '../debug/bridge';
import { createGameStore, SAVE_KEY } from './gameStore';

const flush = () => new Promise((r) => setTimeout(r, 0));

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
    expect(store.getState().gear).toEqual({ rod: 2, reel: 0, lure: 0, boat: 0 });
    expect(store.getState().catchesTotal).toBe(0);
  });
});

describe('debug bridge', () => {
  const setup = (enabled = true) => {
    const store = createGameStore(new MemoryPlayerRepo());
    const bridge = createDebugBridge({ store, enabled: () => enabled, now: () => new Date('2027-01-18T10:00:00Z') });
    return { store, bridge };
  };

  it('parses deep-link commands', () => {
    expect(parseDebugCommand({ cmd: 'grant_coins', amount: '500' })).toEqual({ type: 'grant_coins', amount: 500 });
    expect(parseDebugCommand({ cmd: 'grant_coins', amount: '-5' })).toBeNull();
    expect(parseDebugCommand({ cmd: 'set_date_seed', date: '20270201' })).toEqual({ type: 'set_date_seed', dateKey: '20270201' });
    expect(parseDebugCommand({ cmd: 'set_date_seed', date: 'today' })).toEqual({ type: 'set_date_seed', dateKey: null });
    expect(parseDebugCommand({ cmd: 'set_date_seed', date: '2027-02-01' })).toBeNull();
    expect(parseDebugCommand({ cmd: 'force_bite' })).toEqual({ type: 'force_bite' });
    expect(parseDebugCommand({ cmd: 'rm -rf' })).toBeNull();
  });

  it('reports state and runs commands', () => {
    const { bridge } = setup();
    bridge.setFpsSource(() => 59.6);
    expect(bridge.run({ type: 'grant_coins', amount: 500 })).toEqual({ ok: true });
    expect(bridge.run({ type: 'set_date_seed', dateKey: '20270201' })).toEqual({ ok: true });
    expect(bridge.snapshot()).toMatchObject({ coins: ECONOMY.startingCoins + 500, fps: 60, dateKey: '20270201', screen: 'home' });
    bridge.run({ type: 'set_date_seed', dateKey: null });
    expect(bridge.dateKey()).toBe('20270118');
  });

  it('force bite reaches the fishing loop when a line is in the water', () => {
    const { bridge } = setup();
    expect(bridge.run({ type: 'force_bite' })).toEqual({ ok: false, error: 'no line in the water' });
    const bite = jest.fn();
    const off = bridge.onForceBite(bite);
    expect(bridge.run({ type: 'force_bite' })).toEqual({ ok: true });
    expect(bite).toHaveBeenCalledTimes(1);
    off();
  });

  it('does nothing when the bridge is off', () => {
    const { bridge, store } = setup(false);
    expect(bridge.run({ type: 'grant_coins', amount: 500 })).toEqual({ ok: false, error: 'debug bridge is off' });
    expect(store.getState().coins).toBe(ECONOMY.startingCoins);
  });
});
