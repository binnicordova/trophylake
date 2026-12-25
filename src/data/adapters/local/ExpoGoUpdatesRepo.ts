import type { UpdateCheck, UpdatesInfo, UpdatesRepo } from '../../UpdatesRepo';

/**
 * Expo Go has no expo-updates runtime. The EAS Update adapter (expo-updates, channels and
 * runtime versions) replaces this with the first development build.
 */
export class ExpoGoUpdatesRepo implements UpdatesRepo {
  info(): UpdatesInfo {
    return { channel: null, runtimeVersion: null, updateId: null };
  }

  async check(): Promise<UpdateCheck> {
    return 'unsupported';
  }
}
