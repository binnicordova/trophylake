import { getRepos } from '../data';
import { createGameStore } from './gameStore';
import { PurchaseService } from './purchases';

/** The app's single game store, saved through PlayerRepo (AsyncStorage in Expo Go). */
export const useGameStore = createGameStore(getRepos().player, {
  onLoadError: (e) => getRepos().crash.recordError(e, { during: 'save_load' }),
});

/** The app's real in-app purchases, with entitlements saved through the same PlayerRepo as the game. */
export const purchases = new PurchaseService({
  commerce: getRepos().commerce,
  config: getRepos().config,
  storage: getRepos().player,
  analytics: getRepos().analytics,
  crash: getRepos().crash,
});

export { attemptsOn, createGameStore, initialSave, selectLevel, SAVE_KEY, SAVE_VERSION } from './gameStore';
export type { CardDraft, CatchRecord, GameState, GameStore, GameStoreOptions, LakeMode, SaveData, ScreenName } from './gameStore';
export { ENTITLEMENTS_KEY, PurchaseService, useOwned, type PurchaseSurface, type RestoreSource, type RestoreSummary } from './purchases';
