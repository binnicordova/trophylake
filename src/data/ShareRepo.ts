import type { ComponentRef } from 'react';
import type { View } from 'react-native';

/** A mounted native view, as a ref to `View` gives it. */
export type ViewHandle = ComponentRef<typeof View>;

export type ShareSurface = 'trophy_card' | 'daily_lake_line';

export interface ShareResult {
  /** False when the share sheet is unavailable (e.g. web) or the user dismissed it. */
  completed: boolean;
}

export interface ShareRepo {
  isAvailable(): Promise<boolean>;
  /** Shares a local image file (a captured trophy card). */
  shareImage(fileUri: string, surface: ShareSurface): Promise<ShareResult>;
  /** Shares plain text (the spoiler-free daily line). */
  shareText(text: string, surface: ShareSurface): Promise<ShareResult>;
  /** Copies plain text to the clipboard (the daily line's Copy button). False if it failed. */
  copyText(text: string, surface: ShareSurface): Promise<boolean>;
  /** Captures a mounted view (the trophy card frame) as a PNG file of `size` pixels; returns its URI. */
  captureView(view: ViewHandle, size: { width: number; height: number }): Promise<string>;
}
