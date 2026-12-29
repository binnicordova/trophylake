// Module-level frame stats: the scene writes them every frame and the HUD and debug bridge poll
// them, so nothing re-renders the Canvas. Never put per-frame values in the Zustand store.

export interface FpsSummary {
  frames: number;
  seconds: number;
  avgFps: number;
  /** Average fps of the slowest 1% of frames. */
  low1Fps: number;
  minFps: number;
}

const WINDOW = 1800; // 30 s of frames at 60 fps

export const frameStats = {
  lastT: 0,
  framesTotal: 0,
  instFps: 0,
  windowFrames: 0,
  windowStart: 0,
  calls: 0,
  triangles: 0,
  bufferW: 0,
  bufferH: 0,
  /** Ring buffer of recent frame times (ms). */
  times: new Float32Array(WINDOW),
  count: 0,
  head: 0,
};

export function recordFrame(now: number) {
  const s = frameStats;
  if (s.lastT) {
    const ms = now - s.lastT;
    if (perfMarks.on && ms > SLOW_FRAME_MS) {
      slowFrames.push({ ms: Math.round(ms), frame: s.framesTotal, marks: marksNear(now, ms) });
      if (slowFrames.length > MAX_SLOW) slowFrames.shift();
    }
    s.times[s.head] = ms;
    s.head = (s.head + 1) % WINDOW;
    s.count = Math.min(WINDOW, s.count + 1);
  }
  s.lastT = now;
  s.framesTotal++;
  s.windowFrames++;
  if (!s.windowStart) s.windowStart = now;
  if (now - s.windowStart >= 500) {
    s.instFps = (s.windowFrames * 1000) / (now - s.windowStart);
    s.windowFrames = 0;
    s.windowStart = now;
  }
}

/**
 * Forget the window: the frames drawn behind the startup cover (shader compiles, first uploads) are
 * not frames the player saw, so the fps stats start from the reveal. QA reads them in TL_WARMUP.
 */
export function resetFrameStats() {
  markPaused();
  frameStats.count = 0;
  frameStats.head = 0;
  slowFrames.length = 0;
}

/** Forget the last frame time, so a pause (background, sheet) isn't counted as one long frame. */
export function markPaused() {
  frameStats.lastT = 0;
  frameStats.windowStart = 0;
  frameStats.windowFrames = 0;
  frameStats.instFps = 0;
}

/**
 * Debug-only perf marks: named moments (HUD publish and commit, press, haptic) with their
 * `performance.now()` time, so the slowest fight frames can be explained. Off unless enabled.
 */
export const perfMarks = { on: false, list: [] as { t: number; name: string }[] };

/** Debug-only per-frame costs (ms) summed over the current fight: the loop tick and the HUD updates in it. */
export const perfCost = { tickMs: 0, hudMs: 0, hudSets: 0 };
const MAX_MARKS = 256;

/** A frame slower than this misses the 30 fps floor (spec §9: 60 fps target, never below 30). */
export const SLOW_FRAME_MS = 34;
const MAX_SLOW = 64;
/** Debug-only: every frame over SLOW_FRAME_MS with the marks next to it. The FPS HUD logs and clears it. */
export const slowFrames: { ms: number; frame: number; marks: string[] }[] = [];

export function markPerf(name: string) {
  if (!perfMarks.on) return;
  perfMarks.list.push({ t: performance.now(), name });
  if (perfMarks.list.length > MAX_MARKS) perfMarks.list.shift();
}

/**
 * The marks that fell inside the frame that ended at `end` and took `ms`, plus one frame before it,
 * each with its time in ms from the start of that slow frame (`name@12`; negative = the frame before).
 */
export function marksNear(end: number, ms: number): string[] {
  const start = end - ms;
  return perfMarks.list.filter((m) => m.t > start - 17 && m.t <= end).map((m) => `${m.name}@${Math.round(m.t - start)}`);
}

export function recentFrameTimes(): number[] {
  const s = frameStats;
  const out: number[] = [];
  for (let i = 0; i < s.count; i++) out.push(s.times[(s.head - s.count + i + WINDOW) % WINDOW] as number);
  return out;
}

export function summarizeFrameTimes(times: readonly number[]): FpsSummary {
  if (times.length === 0) return { frames: 0, seconds: 0, avgFps: 0, low1Fps: 0, minFps: 0 };
  const totalMs = times.reduce((a, b) => a + b, 0);
  // A typed-array sort is native and makes no garbage: the comparator sort of 1800 frames was a
  // slow frame of its own every 10 s with the fps HUD on (debug), and fed the GC.
  const sorted = Float64Array.from(times).sort();
  const n = sorted.length;
  const n1 = Math.max(1, Math.floor(n * 0.01));
  let worstSum = 0;
  for (let i = n - n1; i < n; i++) worstSum += sorted[i] as number;
  const worstAvg = worstSum / n1;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  return {
    frames: times.length,
    seconds: round1(totalMs / 1000),
    avgFps: round1((times.length * 1000) / totalMs),
    low1Fps: round1(1000 / worstAvg),
    minFps: round1(1000 / (sorted[n - 1] as number)),
  };
}
