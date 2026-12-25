// 3D render rules (spec §9, docs/architecture.md), kept pure so they're unit-tested.

/** Pixel-ratio cap. A 2× buffer is sharp on phones and halves the fill cost of a 3× screen. */
export const MAX_DPR = 2;
/** Frame cap. On 90/120 Hz phones the lake doesn't need more than 60 fps. */
export const FPS_CAP = 60;

/**
 * R3F's native Canvas always renders at `PixelRatio.get()`. To cap the buffer we render a smaller
 * GL view and scale it back up by this factor (1 when the screen is already at or under the cap).
 */
export function canvasScale(nativeDpr: number, maxDpr: number = MAX_DPR): number {
  if (!(nativeDpr > 0) || nativeDpr <= maxDpr) return 1;
  return nativeDpr / maxDpr;
}

export interface CanvasBox {
  width: number;
  height: number;
  left: number;
  top: number;
  scale: number;
}

/** The shrunken GL view, centred in the stage, that `scale` blows back up to fill it. */
export function canvasBox(stageW: number, stageH: number, scale: number): CanvasBox | null {
  if (!(stageW > 0) || !(stageH > 0)) return null;
  const width = stageW / scale;
  const height = stageH / scale;
  return { width, height, left: (stageW - width) / 2, top: (stageH - height) / 2, scale };
}

export type AppStateName = 'active' | 'background' | 'inactive' | 'unknown' | 'extension';

/**
 * Only an active app renders. In the background or behind a system sheet the loop stops
 * (`frameloop="never"` and no driver), so the lake costs nothing.
 */
export function shouldRender(appState: AppStateName | string): boolean {
  return appState === 'active';
}

/** True when a resume should rebuild the GL canvas (the `canvas_remount_on_resume` insurance flag). */
export function remountOnResume(prev: string, next: string, flagOn: boolean): boolean {
  return flagOn && next === 'active' && prev !== 'active';
}

/** The capped driver advances a frame when at least one cap interval (minus jitter slack) has passed. */
export function dueForFrame(now: number, last: number, fps: number = FPS_CAP, slackMs = 2): boolean {
  return now - last >= 1000 / fps - slackMs;
}
