// The lake's GL snapshot for the trophy card (spec §5 "How capture works", proven in AIN-65):
// 1. GLView.takeSnapshotAsync grabs the 3D scene (react-native-view-shot can't read a GL surface),
// 2. an RN frame view shows it in an Image with fadeDuration={0} and is captured with view-shot,
// 3. expo-sharing opens the share sheet.
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import type { WebGLRenderer } from 'three';

export interface SceneSnapshot {
  uri: string;
  width: number;
  height: number;
}

let renderer: WebGLRenderer | null = null;

export const sceneCapture = {
  /** LakeCanvas registers its renderer on create and clears it on unmount. */
  attach(gl: WebGLRenderer | null) {
    renderer = gl;
  },
  /** The last frame the lake drew, as a PNG file. Null when no lake canvas is mounted. */
  async snapshot(): Promise<SceneSnapshot | null> {
    if (!renderer) return null;
    const snap = await GLView.takeSnapshotAsync(renderer.getContext() as ExpoWebGLRenderingContext, { format: 'png' });
    const uri = typeof snap.uri === 'string' ? snap.uri : String(snap.localUri);
    return { uri, width: snap.width, height: snap.height };
  },
};
