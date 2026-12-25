import { SEASON_1 } from '../config/season1';
import { markPaused, recentFrameTimes, recordFrame, summarizeFrameTimes } from './frameStats';
import { buildIslandLayout, DOCK, GRID, HOME_PROP_COUNT, tileHeightAt } from './islandLayout';
import { PALETTE_ROLES, toScenePalette } from './palette';
import { canvasBox, canvasScale, dueForFrame, remountOnResume, shouldRender } from './renderPolicy';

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

  it('renders only while active', () => {
    expect(shouldRender('active')).toBe(true);
    expect(shouldRender('background')).toBe(false);
    expect(shouldRender('inactive')).toBe(false);
  });

  it('remounts on resume only when the flag is on', () => {
    expect(remountOnResume('background', 'active', false)).toBe(false);
    expect(remountOnResume('background', 'active', true)).toBe(true);
    expect(remountOnResume('active', 'active', true)).toBe(false);
    expect(remountOnResume('active', 'background', true)).toBe(false);
  });

  it('advances at most 60 times a second on a 120 Hz display', () => {
    let last = 0;
    let frames = 0;
    for (let t = 1000 / 120; t <= 1000; t += 1000 / 120) {
      if (dueForFrame(t, last)) {
        last = t;
        frames++;
      }
    }
    expect(frames).toBeLessThanOrEqual(61);
    expect(frames).toBeGreaterThanOrEqual(59);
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
