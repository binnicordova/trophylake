import { assembleRepos, type Repos } from '../../repos';
import { FirebaseAnalyticsRepo } from '../firebase/FirebaseAnalyticsRepo';
import { FirebaseCrashRepo } from '../firebase/FirebaseCrashRepo';
import { loadFirebase } from '../firebase/loadFirebase';
import { ExpoIapCommerce, loadExpoIap } from '../iap/ExpoIapCommerce';
import { BufferedAnalyticsRepo } from '../shared/BufferedAnalyticsRepo';
import { BufferedCrashRepo } from '../shared/BufferedCrashRepo';
import { UnavailableCommerce } from '../shared/UnavailableCommerce';
import { AsyncStoragePlayerRepo } from './AsyncStoragePlayerRepo';
import { ExpoGoUpdatesRepo } from './ExpoGoUpdatesRepo';
import { ExpoShareRepo } from './ExpoShareRepo';

/**
 * The app default: AsyncStorage save, expo-sharing, and analytics + crash reports that always
 * land in the on-device buffer (debug viewer). Store and development builds also send them to
 * Firebase Analytics and Crashlytics; Expo Go has no Firebase native modules and keeps the buffer only.
 * Purchases go through Google Play / StoreKit (expo-iap) in store and development builds; Expo Go
 * has no expo-iap module, so it gets UnavailableCommerce and every offer stays hidden.
 */
export function createLocalRepos(): Repos {
  const firebase = loadFirebase();
  const iap = loadExpoIap();
  const analytics = new BufferedAnalyticsRepo({ console: __DEV__ });
  const crash = new BufferedCrashRepo({ console: __DEV__ });
  return assembleRepos('local', {
    player: new AsyncStoragePlayerRepo(),
    share: new ExpoShareRepo(),
    updates: new ExpoGoUpdatesRepo(),
    analytics: firebase ? new FirebaseAnalyticsRepo(firebase, analytics) : analytics,
    crash: firebase ? new FirebaseCrashRepo(firebase, crash) : crash,
    commerce: iap ? new ExpoIapCommerce(iap) : new UnavailableCommerce(),
  });
}
