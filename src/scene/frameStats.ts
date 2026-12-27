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
    s.times[s.head] = now - s.lastT;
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

export function markPerf(name: string) {
  if (!perfMarks.on) return;
  perfMarks.list.push({ t: performance.now(), name });
  if (perfMarks.list.length > MAX_MARKS) perfMarks.list.shift();
}

/** The marks that fell inside the frame that ended at `end` and took `ms`, plus one frame before it. */
export function marksNear(end: number, ms: number): string[] {
  const from = end - ms - 17;
  return perfMarks.list.filter((m) => m.t > from && m.t <= end).map((m) => m.name);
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
  const worstFirst = [...times].sort((a, b) => b - a);
  const n1 = Math.max(1, Math.floor(worstFirst.length * 0.01));
  const worstAvg = worstFirst.slice(0, n1).reduce((a, b) => a + b, 0) / n1;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  return {
    frames: times.length,
    seconds: round1(totalMs / 1000),
    avgFps: round1((times.length * 1000) / totalMs),
    low1Fps: round1(1000 / worstAvg),
    minFps: round1(1000 / (worstFirst[0] as number)),
  };
}
