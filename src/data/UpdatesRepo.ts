export interface UpdatesInfo {
  /** `null` in Expo Go and dev builds without expo-updates. */
  channel: string | null;
  runtimeVersion: string | null;
  updateId: string | null;
}

export type UpdateCheck = 'available' | 'not_available' | 'unsupported';

export interface UpdatesRepo {
  info(): UpdatesInfo;
  check(): Promise<UpdateCheck>;
}
