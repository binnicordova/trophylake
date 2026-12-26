import { bobberDip, castDir, fightPose, fishingView, landingPoint, linePoints, lureArc, RIG, rodTipFor, showView, WATER_Y } from './rig';

const straight = { aimRad: 0, distanceM: 10 };

describe('cast geometry', () => {
  it('throws straight out along the dock, and positive aim goes to screen-right (+Z)', () => {
    const p = landingPoint(straight);
    expect(p[0]).toBeCloseTo(RIG.rodTip[0] + 10);
    expect(p[1]).toBe(WATER_Y);
    expect(p[2]).toBeCloseTo(RIG.rodTip[2]);
    expect(landingPoint({ aimRad: 0.4, distanceM: 10 })[2]).toBeGreaterThan(RIG.rodTip[2]);
    expect(landingPoint({ aimRad: -0.4, distanceM: 10 })[2]).toBeLessThan(RIG.rodTip[2]);
    expect(Math.hypot(...castDir(0.3))).toBeCloseTo(1);
  });

  it('turns the rod with the aim, about its butt', () => {
    expect(rodTipFor(0)).toEqual([...RIG.rodTip]);
    const len = (t: readonly number[]) => Math.hypot(t[0]! - RIG.rodButt[0], t[2]! - RIG.rodButt[2]);
    expect(len(rodTipFor(0.4))).toBeCloseTo(len(RIG.rodTip));
    expect(rodTipFor(0.4)[2]).toBeGreaterThan(RIG.rodTip[2]);
    expect(rodTipFor(-0.4)[2]).toBeLessThan(RIG.rodTip[2]);
  });

  it('flies the lure from the rod tip to the landing point over an arc', () => {
    const start = lureArc(straight, 0);
    const end = lureArc(straight, 1);
    expect(start).toEqual([RIG.rodTip[0], RIG.rodTip[1], RIG.rodTip[2]]);
    expect(end[0]).toBeCloseTo(landingPoint(straight)[0]);
    expect(end[1]).toBeCloseTo(WATER_Y);
    const mid = lureArc(straight, 0.5);
    expect(mid[1]).toBeGreaterThan((RIG.rodTip[1] + WATER_Y) / 2 + 1);
    // Bad input never throws the lure off the arc.
    expect(lureArc(straight, Number.NaN)).toEqual(start);
    expect(lureArc(straight, 7)).toEqual(end);
  });

  it('dips the bobber three times in the 900 ms hook window', () => {
    expect(bobberDip(-1)).toBe(0);
    expect(bobberDip(0)).toBe(0);
    for (const peak of [0.15, 0.45, 0.75]) expect(bobberDip(peak)).toBeGreaterThan(0.08);
    for (const rest of [0.0001, 0.3, 0.6]) expect(bobberDip(rest)).toBeLessThan(0.01);
    expect(bobberDip(1.5)).toBeLessThan(0.031);
  });
});

describe('the hooked fish', () => {
  const base = { target: straight, t: 3, run: null, leaps: false, phase: 0 };
  const along = (p: readonly number[]) => p[0]! - RIG.rodTip[0];

  it('is reeled from the landing point to the dock as progress goes 0 → 1', () => {
    const far = fightPose({ ...base, progress: 0 });
    const near = fightPose({ ...base, progress: 1 });
    expect(along(far.position)).toBeCloseTo(10, 5);
    expect(along(near.position)).toBeCloseTo(RIG.nearM, 5);
    expect(near.position[1]).toBeCloseTo(WATER_Y + 0.02);
  });

  it('heads away from the rod, swings wider on a run, and only leapers leap', () => {
    for (let t = 0; t < 6; t += 0.37) {
      const pose = fightPose({ ...base, t, progress: 0.3 });
      // Snout direction (cos yaw, -sin yaw) points away from the dock.
      expect(Math.cos(pose.yaw)).toBeGreaterThan(0);
    }
    const calmSide = Math.max(...[0, 1, 2, 3, 4].map((t) => Math.abs(fightPose({ ...base, t: t + 0.5, progress: 0.3 }).position[2] - RIG.rodTip[2])));
    const runSide = Math.max(...[0, 1, 2, 3, 4].map((t) => Math.abs(fightPose({ ...base, t: t + 0.5, progress: 0.3, run: 0.5 }).position[2] - RIG.rodTip[2])));
    expect(runSide).toBeGreaterThan(calmSide);
    expect(fightPose({ ...base, progress: 0.3, run: 0.5 }).position[1]).toBeCloseTo(WATER_Y + 0.02);
    const leap = fightPose({ ...base, progress: 0.3, run: 0.5, leaps: true });
    expect(leap.position[1]).toBeGreaterThan(WATER_Y + 0.5);
    expect(leap.pitch).toBeGreaterThan(0);
  });

  it('survives bad numbers', () => {
    const pose = fightPose({ ...base, progress: Number.NaN, target: { aimRad: Number.NaN, distanceM: Number.NaN } });
    for (const v of pose.position) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('cameras', () => {
  it('zooms in on a far fish but stays within 36–50°', () => {
    const near = fishingView(0, [RIG.dockEnd[0] + 4, WATER_Y, RIG.dockEnd[2]]);
    const far = fishingView(0, [RIG.dockEnd[0] + 18, WATER_Y, RIG.dockEnd[2]]);
    expect(near.fov).toBe(RIG.fov);
    expect(far.fov).toBeLessThan(near.fov);
    expect(far.fov).toBeGreaterThanOrEqual(36);
    expect(fishingView(0, null).eye[1]).toBeGreaterThan(1.5);
  });

  it('frames the landed fish across ~62% of the width, in the top part of the screen', () => {
    for (const [len, aspect] of [
      [0.15, 0.45],
      [0.6, 0.45],
      [0.4, 0.75],
    ] as const) {
      const v = showView(len, aspect);
      const dist = Math.hypot(v.eye[0] - v.look[0], v.eye[2] - v.look[2]);
      const halfH = Math.atan(Math.tan((v.fov / 2) * (Math.PI / 180)) * aspect);
      expect(len / (2 * dist * Math.tan(halfH))).toBeCloseTo(RIG.showWidthFrac, 1);
      expect(v.look[1]).toBeLessThan(0.95); // aimed below the fish, so it sits above the card
    }
  });
});

it('draws the line from the rod tip to its end with a sag', () => {
  const end = [RIG.rodTip[0] + 6, WATER_Y, RIG.rodTip[2]] as const;
  const pts = linePoints(RIG.rodTip, end, 0.5, 9, new Float32Array(27));
  expect([pts[0], pts[1], pts[2]].map((v) => Math.round(v! * 1000) / 1000)).toEqual(RIG.rodTip.map((v) => Math.round(v * 1000) / 1000));
  expect(pts[24]).toBeCloseTo(end[0], 4);
  expect(pts[25]).toBeCloseTo(end[1], 4);
  const chordMidY = (RIG.rodTip[1] + WATER_Y) / 2;
  expect(pts[13]!).toBeLessThan(chordMidY - 0.2);
});
