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
 * Only an active app on a focused screen renders. In the background, behind a system sheet or
 * under another screen (e.g. `/debug` pushed over Home) the loop stops (`frameloop="never"` and
 * no driver), so the lake costs nothing.
 */
export function shouldRender(appState: AppStateName | string, focused = true): boolean {
  return focused && appState === 'active';
}

/** True when a resume should rebuild the GL canvas (the `canvas_remount_on_resume` insurance flag). */
export function remountOnResume(prev: string, next: string, flagOn: boolean): boolean {
  return flagOn && next === 'active' && prev !== 'active';
}

export interface CapFrame {
  /** The cap's new frame slot (ms, same clock as `requestAnimationFrame`). Pass it back next vsync. */
  lastMs: number;
  /** What to pass to R3F's `advance()`. With frameloop="never" R3F uses it as `clock.elapsedTime`, so it's **seconds**. */
  advanceS: number;
}

/**
 * One vsync of the capped driver: `rafMs` is the `requestAnimationFrame` timestamp and `lastMs` the
 * previous frame slot. Returns null to skip this vsync.
 *
 * The slot moves by exactly one cap interval, so the cap keeps its phase and holds 60 fps on 75, 90
 * and 144 Hz screens too (resetting it to `rafMs` rounds every frame up to whole vsyncs: 45 fps at
 * 90 Hz). After a stall of more than two intervals it resyncs to `rafMs` instead of banking frames.
 * `slackMs` absorbs vsync jitter on a 60 Hz screen.
 */
export function capFrame(rafMs: number, lastMs: number, fps: number = FPS_CAP, slackMs = 2): CapFrame | null {
  const interval = 1000 / fps;
  const elapsed = rafMs - lastMs;
  if (elapsed < interval - slackMs) return null;
  return { lastMs: elapsed > 2 * interval ? rafMs : lastMs + interval, advanceS: rafMs / 1000 };
}
