import { getRepos } from '../data';
import { createGameStore } from './gameStore';

/** The app's single game store, saved through PlayerRepo (AsyncStorage in Expo Go). */
export const useGameStore = createGameStore(getRepos().player);

export { createGameStore, initialSave, selectLevel, SAVE_KEY, SAVE_VERSION } from './gameStore';
export type { CatchRecord, GameState, GameStore, SaveData, ScreenName } from './gameStore';
