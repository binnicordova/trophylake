import Constants, { ExecutionEnvironment } from 'expo-constants';

type Params = Record<string, string | number>;

/**
 * The slice of Firebase Analytics + Crashlytics the adapters use. Kept vendor-neutral so the
 * adapters can be tested with a fake, and so no Firebase type leaks out of src/data/adapters.
 */
export interface FirebaseSdk {
  logEvent(name: string, params?: Params): void;
  setUserProperty(name: string, value: string): void;
  log(message: string): void;
  recordError(error: Error): void;
}

const ignoreRejection = (result: unknown) => {
  if (result && typeof (result as Promise<unknown>).then === 'function') {
    (result as Promise<unknown>).then(undefined, () => undefined);
  }
};

/**
 * Loads React Native Firebase in store and development builds. Returns null (and the app keeps
 * the on-device buffer only) when:
 * - running in Expo Go, which has no Firebase native modules;
 * - the binary was built without them, or without `google-services.json`, so there is no
 *   default Firebase app.
 *
 * The SDKs are required lazily, inside this function, so Expo Go never evaluates them.
 */
export function loadFirebase(): FirebaseSdk | null {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return null;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const analyticsSdk = require('@react-native-firebase/analytics') as typeof import('@react-native-firebase/analytics');
    const crashSdk = require('@react-native-firebase/crashlytics') as typeof import('@react-native-firebase/crashlytics');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const analytics = analyticsSdk.getAnalytics();
    const crashlytics = crashSdk.getCrashlytics();
    const logEvent = analyticsSdk.logEvent as unknown as (a: typeof analytics, name: string, params?: Params) => unknown;
    return {
      logEvent: (name, params) => ignoreRejection(logEvent(analytics, name, params)),
      setUserProperty: (name, value) => ignoreRejection(analyticsSdk.setUserProperty(analytics, name, value)),
      log: (message) => crashSdk.log(crashlytics, message),
      recordError: (error) => crashSdk.recordError(crashlytics, error),
    };
  } catch {
    return null;
  }
}
