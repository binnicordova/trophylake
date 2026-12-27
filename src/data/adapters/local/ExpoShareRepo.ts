import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';
import type { ShareRepo, ShareResult, ShareSurface } from '../../ShareRepo';

/** Images go through expo-sharing (spec §5 capture flow); the daily text line uses RN Share. */
export class ExpoShareRepo implements ShareRepo {
  isAvailable(): Promise<boolean> {
    return Sharing.isAvailableAsync();
  }

  async shareImage(fileUri: string, _surface: ShareSurface): Promise<ShareResult> {
    if (!(await Sharing.isAvailableAsync())) return { completed: false };
    // expo-sharing resolves when the sheet closes and can't tell a share from a dismiss.
    await Sharing.shareAsync(fileUri, { mimeType: 'image/png', dialogTitle: 'Share your trophy' });
    return { completed: true };
  }

  async shareText(text: string, _surface: ShareSurface): Promise<ShareResult> {
    const result = await Share.share({ message: text });
    return { completed: result.action === Share.sharedAction };
  }

  copyText(text: string, _surface: ShareSurface): Promise<boolean> {
    return Clipboard.setStringAsync(text);
  }
}
