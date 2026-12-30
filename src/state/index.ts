import { getRepos } from '../data';
import { createGameStore } from './gameStore';

/** The app's single game store, saved through PlayerRepo (AsyncStorage in Expo Go). */
export const useGameStore = createGameStore(getRepos().player, {
  onLoadError: (e) => getRepos().crash.recordError(e, { during: 'save_load' }),
});

export { attemptsOn, createGameStore, initialSave, selectLevel, SAVE_KEY, SAVE_VERSION } from './gameStore';
export type { CardDraft, CatchRecord, GameState, GameStore, GameStoreOptions, LakeMode, SaveData, ScreenName } from './gameStore';
