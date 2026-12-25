import { assembleRepos, type Repos } from '../../repos';
import { AsyncStoragePlayerRepo } from './AsyncStoragePlayerRepo';
import { ExpoGoUpdatesRepo } from './ExpoGoUpdatesRepo';
import { ExpoShareRepo } from './ExpoShareRepo';

/** The Expo Go default: AsyncStorage save, expo-sharing, console + buffer analytics. */
export function createLocalRepos(): Repos {
  return assembleRepos('local', {
    player: new AsyncStoragePlayerRepo(),
    share: new ExpoShareRepo(),
    updates: new ExpoGoUpdatesRepo(),
    console: __DEV__,
  });
}
