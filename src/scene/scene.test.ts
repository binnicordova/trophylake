import { SEASON_1 } from '../config/season1';
import { createRng } from '../game/rng';
import { markPaused, markPerf, marksNear, perfMarks, recentFrameTimes, recordFrame, resetFrameStats, slowFrames, summarizeFrameTimes } from './frameStats';
import { buildIslandLayout, DOCK, GRID, HOME_PROP_COUNT, tileHeightAt } from './islandLayout';
import { PALETTE_ROLES, toScenePalette } from './palette';
import { canvasBox, canvasScale, capFrame, newWarmGate, remountOnResume, shouldRender, WARM_MAX_MS, WARM_STREAK, warmStep } from './renderPolicy';

describe('palette', () => {
  it('maps the 8 season colours to scene roles in order', () => {
    const p = toScenePalette(SEASON_1.palette);
    expect(Object.keys(p)).toEqual([...PALETTE_ROLES]);
    expect(p.waterDeep).toBe(SEASON_1.palette.colors[0]);
    expect(p.sky).toBe(SEASON_1.palette.colors[7]);
  });
});

describe('island layout', () => {
  it('is the same for the same seed', () => {
    expect(buildIslandLayout('s')).toEqual(buildIslandLayout('s'));
  });

  it('differs for another seed', () => {
    expect(buildIslandLayout('a').props).not.toEqual(buildIslandLayout('b').props);
  });

  it('has a full grid with a sand ring and the home prop budget', () => {
    const l = buildIslandLayout();
    expect(l.tiles).toHaveLength(GRID * GRID);
    expect(l.tiles.filter((t) => t.edge)).toHaveLength(4 * GRID - 4);
    expect(l.props).toHaveLength(HOME_PROP_COUNT);
    expect(l.dock.planks.length).toBeGreaterThan(0);
  });

  it('keeps trees off the sand ring and props off the dock', () => {
    for (const p of buildIslandLayout().props) {
      if (p.kind === 'pine' || p.kind === 'round') {
        expect(Math.abs(p.x)).toBeLessThan(GRID / 2 - 1);
        expect(Math.abs(p.z)).toBeLessThan(GRID / 2 - 1);
      }
      expect(p.x > 3 && Math.abs(p.z - DOCK.startZ) < 0.6).toBe(false);
    }
  });

  it('reads tile heights, clamped to the grid', () => {
    const { tiles } = buildIslandLayout();
    expect(tileHeightAt(tiles, -100, -100)).toBe(0); // corner tile is sand (edge)
    expect(tileHeightAt(tiles, 0.2, 0.2)).toBeGreaterThan(0);
  });
});

describe('render policy', () => {
  it('caps the pixel ratio at 2', () => {
    expect(canvasScale(1)).toBe(1);
    expect(canvasScale(2)).toBe(1);
    expect(canvasScale(3)).toBe(1.5);
    expect(canvasScale(2.625)).toBeCloseTo(1.3125);
    expect(canvasScale(0)).toBe(1);
  });

  it('shrinks and centres the GL view so scaling fills the stage', () => {
    const box = canvasBox(400, 800, 2)!;
    expect(box).toEqual({ width: 200, height: 400, left: 100, top: 200, scale: 2 });
    expect(box.width * box.scale).toBe(400);
    expect(canvasBox(0, 800, 2)).toBeNull();
  });

  it('renders only while active and focused', () => {
    expect(shouldRender('active')).toBe(true);
    expect(shouldRender('background')).toBe(false);
    expect(shouldRender('inactive')).toBe(false);
    expect(shouldRender('active', true)).toBe(true);
    expect(shouldRender('active', false)).toBe(false); // e.g. /debug pushed over Home
    expect(shouldRender('background', true)).toBe(false);
  });

  it('remounts on resume only when the flag is on', () => {
    expect(remountOnResume('background', 'active', false)).toBe(false);
    expect(remountOnResume('background', 'active', true)).toBe(true);
    expect(remountOnResume('active', 'active', true)).toBe(false);
    expect(remountOnResume('active', 'background', true)).toBe(false);
  });

  /** Runs the driver's step on `vsyncs` rAF timestamps and returns what it passed to advance(). */
  function drive(vsyncs: number[]): number[] {
    let last = 0;
    const advanced: number[] = [];
    for (const t of vsyncs) {
      const frame = capFrame(t, last);
      if (frame) {
        last = frame.lastMs;
        advanced.push(frame.advanceS);
      }
    }
    return advanced;
  }

  /** rAF timestamps (ms) for `seconds` of a `hz` display, starting at an arbitrary app uptime. */
  function vsyncs(hz: number, seconds: number, jitterMs = 0, startMs = 5_000): number[] {
    const rng = createRng(`vsync-${hz}`);
    const out: number[] = [];
    for (let i = 1; i <= hz * seconds; i++) out.push(startMs + (i * 1000) / hz + rng.range(-jitterMs, jitterMs));
    return out;
  }

  it.each([
    ['60 Hz with ±1.2 ms jitter', 60, 1.2],
    ['75 Hz', 75, 0],
    ['90 Hz', 90, 0],
    ['120 Hz', 120, 0],
    ['144 Hz', 144, 0],
  ])('holds the 60 fps cap on a %s display', (_label, hz, jitter) => {
    const seconds = 10;
    const fps = drive(vsyncs(hz, seconds, jitter)).length / seconds;
    expect(fps).toBeGreaterThanOrEqual(59);
    expect(fps).toBeLessThanOrEqual(61);
  });

  it('advances R3F in seconds, not rAF milliseconds', () => {
    const advanced = drive(vsyncs(90, 2));
    expect(advanced[0]).toBeCloseTo(5.0111, 3); // first vsync at 5011.1 ms → 5.0111 s
    const gaps = advanced.slice(1).map((s, i) => s - advanced[i]!);
    // Every delta is about one vsync or two (60 fps out of 90 Hz), in seconds.
    for (const d of gaps) expect(d).toBeGreaterThan(0.01);
    for (const d of gaps) expect(d).toBeLessThan(0.025);
    // So a 24 s sway takes 24 s of rAF time.
    expect(advanced[advanced.length - 1]! - advanced[0]!).toBeCloseTo(2, 1);
  });

  it('resyncs after a stall instead of bursting to catch up', () => {
    const before = vsyncs(120, 1);
    const after = vsyncs(120, 1, 0, 6_500); // 500 ms with no vsync (GC pause, system sheet)
    const advanced = drive([...before, ...after]);
    const burst = advanced.filter((s) => s > 6.5 && s <= 6.6).length; // the first 100 ms after the stall
    expect(burst).toBeLessThanOrEqual(7);
    expect(advanced.filter((s) => s > 6.5).length).toBeGreaterThanOrEqual(59);
    expect(advanced.filter((s) => s > 6.5).length).toBeLessThanOrEqual(61);
  });

  it('skips a vsync that comes too soon and keeps the cap phase', () => {
    expect(capFrame(1010, 1000)).toBeNull();
    const due = capFrame(1022.2, 1000)!;
    expect(due.lastMs).toBe(1000 + 1000 / 60); // one interval on, not reset to 1022.2
    expect(due.advanceS).toBeCloseTo(1.0222, 9);
    expect(capFrame(2000, 1000)).toEqual({ lastMs: 2000, advanceS: 2 }); // stall: resync, no banking
  });
});

describe('frame stats', () => {
  it('summarises frame times', () => {
    const times = Array.from({ length: 99 }, () => 1000 / 60).concat([100]);
    const s = summarizeFrameTimes(times);
    expect(s.frames).toBe(100);
    expect(s.minFps).toBe(10);
    expect(s.low1Fps).toBe(10);
    expect(s.avgFps).toBeGreaterThan(50);
    expect(summarizeFrameTimes([]).avgFps).toBe(0);
  });

  it('does not count a pause as one long frame', () => {
    recordFrame(1000);
    recordFrame(1016);
    markPaused();
    recordFrame(60_000);
    recordFrame(60_016);
    const recent = recentFrameTimes();
    expect(Math.max(...recent)).toBeLessThan(20);
  });
});

describe('startup warm-up', () => {
  it('waits for a streak of frames under the floor after the compile frame', () => {
    const g = newWarmGate();
    let t = 0;
    expect(warmStep(g, t, 0, 34)).toBe(false); // first frame: compiles
    t += 200;
    expect(warmStep(g, t, 200, 34)).toBe(false); // the compile shows up as the 2nd frame's time
    for (let i = 0; i < WARM_STREAK - 1; i++) {
      t += 16;
      expect(warmStep(g, t, 16, 34)).toBe(false);
    }
    t += 16;
    expect(warmStep(g, t, 16, 34)).toBe(true);
    expect(g.maxFrameMs).toBe(200);
  });

  it('restarts the streak on a slow frame and gives up waiting after WARM_MAX_MS', () => {
    const g = newWarmGate();
    warmStep(g, 0, 0, 34);
    for (let i = 0; i < WARM_STREAK - 1; i++) warmStep(g, 16 * (i + 1), 16, 34);
    expect(warmStep(g, 200, 60, 34)).toBe(false);
    expect(g.streak).toBe(0);
    expect(warmStep(g, WARM_MAX_MS, 60, 34)).toBe(true);
  });

  it('resets the stats at the reveal so hidden frames are not counted', () => {
    recordFrame(1000);
    recordFrame(1300);
    resetFrameStats();
    expect(recentFrameTimes()).toEqual([]);
    expect(slowFrames).toEqual([]);
    recordFrame(2000);
    recordFrame(2016);
    expect(recentFrameTimes()).toEqual([16]);
  });
});

describe('perf marks', () => {
  afterEach(() => {
    perfMarks.on = false;
    perfMarks.list.length = 0;
  });

  it('labels each mark with its time from the start of the slow frame', () => {
    perfMarks.on = true;
    const now = performance.now();
    markPerf('cue:landed');
    expect(marksNear(now + 40, 40)).toEqual([expect.stringMatching(/^cue:landed@-?\d+$/)]);
    expect(marksNear(now - 100, 10)).toEqual([]);
  });
});
