import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import type { ShareRepo, ShareResult, ShareSurface, ViewHandle } from '../../ShareRepo';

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

  captureView(view: ViewHandle, size: { width: number; height: number }): Promise<string> {
    // view-shot's CaptureTarget predates React Native's typed element refs; the handle is what it expects at runtime.
    return captureRef(view as unknown as Parameters<typeof captureRef>[0], { format: 'png', result: 'tmpfile', quality: 1, ...size });
  }
}
