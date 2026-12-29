import { FirebaseAnalyticsRepo, toGaParams } from './FirebaseAnalyticsRepo';
import { FirebaseCrashRepo } from './FirebaseCrashRepo';
import type { FirebaseSdk } from './loadFirebase';

function fakeSdk(overrides: Partial<FirebaseSdk> = {}) {
  const calls: { fn: string; args: unknown[] }[] = [];
  const sdk: FirebaseSdk = {
    logEvent: (...args) => void calls.push({ fn: 'logEvent', args }),
    setUserProperty: (...args) => void calls.push({ fn: 'setUserProperty', args }),
    log: (...args) => void calls.push({ fn: 'log', args }),
    recordError: (...args) => void calls.push({ fn: 'recordError', args }),
    ...overrides,
  };
  return { sdk, calls };
}

describe('toGaParams', () => {
  it('turns booleans into 1/0 and keeps strings and numbers', () => {
    expect(toGaParams({ won: true, lost: false, cm: 51.2, species: 'bass' })).toEqual({
      won: 1,
      lost: 0,
      cm: 51.2,
      species: 'bass',
    });
    expect(toGaParams()).toBeUndefined();
  });
});

describe('FirebaseAnalyticsRepo', () => {
  it('sends events and user properties to Firebase and keeps the on-device buffer', () => {
    const { sdk, calls } = fakeSdk();
    const repo = new FirebaseAnalyticsRepo(sdk);
    repo.logEvent('level_start', { mode: 'daily', first: true });
    repo.setUserProperty('device_tier', 2);

    expect(calls).toEqual([
      { fn: 'logEvent', args: ['level_start', { mode: 'daily', first: 1 }] },
      { fn: 'setUserProperty', args: ['device_tier', '2'] },
    ]);
    expect(repo.recent().map((e) => e.name)).toEqual(['user_property:device_tier', 'level_start']);
    repo.clear();
    expect(repo.recent()).toHaveLength(0);
  });

  it('never throws when the SDK does', () => {
    const { sdk } = fakeSdk({
      logEvent: () => {
        throw new Error('native gone');
      },
      setUserProperty: () => {
        throw new Error('native gone');
      },
    });
    const repo = new FirebaseAnalyticsRepo(sdk);
    expect(() => repo.logEvent('loop_complete')).not.toThrow();
    expect(() => repo.setUserProperty('found_us', 'friend')).not.toThrow();
    expect(repo.recent()).toHaveLength(2);
  });
});

describe('FirebaseCrashRepo', () => {
  it('reports handled errors with their context, and breadcrumbs', () => {
    const { sdk, calls } = fakeSdk();
    const repo = new FirebaseCrashRepo(sdk);
    repo.log('cast');
    const error = new Error('save failed');
    repo.recordError(error, { during: 'save_load' });
    repo.recordError('not an Error');

    expect(calls[0]).toEqual({ fn: 'log', args: ['cast'] });
    expect(calls[1]).toEqual({ fn: 'log', args: ['context {"during":"save_load"}'] });
    expect(calls[2]).toEqual({ fn: 'recordError', args: [error] });
    expect(calls[3]?.fn).toBe('recordError');
    expect((calls[3]?.args[0] as Error).message).toBe('not an Error');
    expect(repo.recent()).toHaveLength(2);
  });

  it("leaves uncaught errors to React Native Firebase's own global handler", () => {
    const { sdk, calls } = fakeSdk();
    const repo = new FirebaseCrashRepo(sdk);
    repo.recordError(new Error('boom'), { fatal: true, uncaught: true });
    expect(calls).toHaveLength(0);
    expect(repo.recent()).toHaveLength(1);
  });

  it('never throws when the SDK does', () => {
    const { sdk } = fakeSdk({
      recordError: () => {
        throw new Error('native gone');
      },
      log: () => {
        throw new Error('native gone');
      },
    });
    const repo = new FirebaseCrashRepo(sdk);
    expect(() => repo.recordError(new Error('x'), { during: 'season_load' })).not.toThrow();
    expect(() => repo.log('reel')).not.toThrow();
  });
});

describe('loadFirebase', () => {
  afterEach(() => jest.resetModules());

  it('returns null in Expo Go, without touching the Firebase SDKs', () => {
    jest.doMock('expo-constants', () => ({
      __esModule: true,
      default: { executionEnvironment: 'storeClient' },
      ExecutionEnvironment: { StoreClient: 'storeClient', Standalone: 'standalone', Bare: 'bare' },
    }));
    const analytics = jest.fn();
    jest.doMock('@react-native-firebase/analytics', () => {
      analytics();
      return {};
    });
    const { loadFirebase } = require('./loadFirebase');
    expect(loadFirebase()).toBeNull();
    expect(analytics).not.toHaveBeenCalled();
  });

  it('returns null when the native Firebase app is missing', () => {
    jest.doMock('expo-constants', () => ({
      __esModule: true,
      default: { executionEnvironment: 'standalone' },
      ExecutionEnvironment: { StoreClient: 'storeClient', Standalone: 'standalone', Bare: 'bare' },
    }));
    jest.doMock('@react-native-firebase/analytics', () => ({
      getAnalytics: () => {
        throw new Error("No Firebase App '[DEFAULT]' has been created");
      },
    }));
    jest.doMock('@react-native-firebase/crashlytics', () => ({ getCrashlytics: () => ({}) }));
    const { loadFirebase } = require('./loadFirebase');
    expect(loadFirebase()).toBeNull();
  });

  it('wraps the modular SDK in a store build', () => {
    jest.doMock('expo-constants', () => ({
      __esModule: true,
      default: { executionEnvironment: 'standalone' },
      ExecutionEnvironment: { StoreClient: 'storeClient', Standalone: 'standalone', Bare: 'bare' },
    }));
    const logEvent = jest.fn(() => Promise.reject(new Error('offline')));
    const recordError = jest.fn();
    jest.doMock('@react-native-firebase/analytics', () => ({
      getAnalytics: () => 'A',
      logEvent,
      setUserProperty: jest.fn(() => Promise.resolve()),
    }));
    jest.doMock('@react-native-firebase/crashlytics', () => ({
      getCrashlytics: () => 'C',
      log: jest.fn(),
      recordError,
    }));
    const { loadFirebase } = require('./loadFirebase');
    const sdk = loadFirebase();
    expect(sdk).not.toBeNull();
    expect(() => sdk.logEvent('loop_complete', { n: 1 })).not.toThrow();
    expect(logEvent).toHaveBeenCalledWith('A', 'loop_complete', { n: 1 });
    const error = new Error('x');
    sdk.recordError(error);
    expect(recordError).toHaveBeenCalledWith('C', error);
  });
});
