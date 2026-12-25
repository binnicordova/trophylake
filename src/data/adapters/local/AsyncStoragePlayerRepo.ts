import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PlayerRepo } from '../../PlayerRepo';

/** The on-device save. AsyncStorage is included in Expo Go. */
export class AsyncStoragePlayerRepo implements PlayerRepo {
  load(key: string): Promise<string | null> {
    return AsyncStorage.getItem(key);
  }

  save(key: string, value: string): Promise<void> {
    return AsyncStorage.setItem(key, value);
  }

  remove(key: string): Promise<void> {
    return AsyncStorage.removeItem(key);
  }
}
