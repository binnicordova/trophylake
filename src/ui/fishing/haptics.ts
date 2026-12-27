// Haptics for the fishing loop (design §4: the bite is shape + motion + haptic + sound). expo-haptics
// is in Expo Go. Every call is fire-and-forget: a device without a vibrator just does nothing.
// The settings toggle (design screen 14) comes with the settings screen.
import * as Haptics from 'expo-haptics';
import type { FishingCue } from '../../game/fishing';
import { markPerf } from '../../scene/frameStats';

export type HapticKind = 'tick' | 'snapRisk';

const quiet = (p: Promise<unknown>) => {
  p.catch(() => undefined);
};

const twice = (style: Haptics.ImpactFeedbackStyle, gapMs: number) => {
  quiet(Haptics.impactAsync(style));
  setTimeout(() => quiet(Haptics.impactAsync(style)), gapMs);
};

export function playCueHaptic(cue: FishingCue) {
  switch (cue) {
    case 'bite':
      twice(Haptics.ImpactFeedbackStyle.Heavy, 140); // heavy, twice (design §4 screen 03)
      break;
    case 'hooked':
      quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
      break;
    case 'splash':
      quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
      break;
    case 'run_warning':
      quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
      break;
    case 'landed':
      quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
      break;
    case 'escaped':
      quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
      break;
    default:
      break;
  }
}

export function haptic(kind: HapticKind) {
  markPerf(`haptic:${kind}`);
  if (kind === 'tick') quiet(Haptics.selectionAsync());
  else twice(Haptics.ImpactFeedbackStyle.Heavy, 110);
}
