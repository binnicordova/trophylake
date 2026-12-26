// Where things are in the fishing view (design §1 "Fishing" camera, §4 screens 02–05). Pure numbers,
// no three.js, so Jest pins them: the rod tip, the lure's arc, the bobber's dips, the hooked fish's
// path and the camera for each phase. FishingRig.tsx turns these into meshes every frame.
//
// World axes: the dock points along +X (DOCK in islandLayout), the camera looks out along it, and
// screen-right is +Z. A cast's aim rotates the throw around Y; negative aim is to the left (-Z).
import type { CastTarget } from '../../game/fishing';
import { DOCK } from '../islandLayout';

export type Vec3 = readonly [number, number, number];

/** The water plane's height (LakeScene draws it here). */
export const WATER_Y = -0.22;

const DOCK_END_X = DOCK.startX + DOCK.dirX * (DOCK.planks - 1) * DOCK.step;
const DOCK_END_Z = DOCK.startZ + DOCK.dirZ * (DOCK.planks - 1) * DOCK.step;

export const RIG = {
  /** Where the angler stands: the last plank. */
  dockEnd: [DOCK_END_X, 0.02, DOCK_END_Z] as Vec3,
  /** The rod's butt (in the angler's hands) and its tip at aim 0. The rod turns with the aim (`rodTipFor`). */
  rodButt: [DOCK_END_X - 0.55, 0.85, DOCK_END_Z + 0.62] as Vec3,
  rodTip: [DOCK_END_X + 0.65, 1.5, DOCK_END_Z + 0.28] as Vec3,
  /** The lure's arc peaks this high above the straight line, plus a bit per metre of cast. */
  arcBaseM: 1.1,
  arcPerM: 0.12,
  /** The hooked fish is drawn this many times life size, so it reads at 4–18 m (gameplay scale). */
  fightScale: 2.6,
  /** When landed, the fish is reeled in to this far out from the rod tip. */
  nearM: 1.8,
  /** Fishing camera: behind and above the angler, looking out over the water. */
  eyeBack: 3.2,
  eyeUp: 2.0,
  eyeSide: 0.2,
  fov: 50,
  /** Catch-result camera: the fish fills about this much of the screen width, and sits this far from the top. */
  showWidthFrac: 0.62,
  showTopFrac: 0.3,
} as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** The unit throw direction on the water for an aim angle. */
export function castDir(aimRad: number): Vec3 {
  const a = Number.isFinite(aimRad) ? aimRad : 0;
  return [Math.cos(a), 0, Math.sin(a)];
}

/** The rod tip when the rod points along `aimRad`: the aim-0 tip turned about the butt. */
export function rodTipFor(aimRad: number): Vec3 {
  const [c, , s] = castDir(aimRad);
  const b = RIG.rodButt;
  const x = RIG.rodTip[0] - b[0];
  const z = RIG.rodTip[2] - b[2];
  return [b[0] + x * c - z * s, RIG.rodTip[1], b[2] + x * s + z * c];
}

/** Where the lure lands: `distanceM` out from the rod tip along the aim, on the water. */
export function landingPoint(target: Pick<CastTarget, 'aimRad' | 'distanceM'>): Vec3 {
  const d = castDir(target.aimRad);
  const tip = rodTipFor(target.aimRad);
  const dist = Number.isFinite(target.distanceM) ? Math.max(0, target.distanceM) : 0;
  return [tip[0] + d[0] * dist, WATER_Y, tip[2] + d[2] * dist];
}

/** The lure in flight, `u` 0 → 1 from the rod tip to the landing point: a parabola above the chord. */
export function lureArc(target: Pick<CastTarget, 'aimRad' | 'distanceM'>, u: number): Vec3 {
  const t = clamp(Number.isFinite(u) ? u : 0, 0, 1);
  const end = landingPoint(target);
  const p = lerp3(rodTipFor(target.aimRad), end, t);
  const h = RIG.arcBaseM + RIG.arcPerM * target.distanceM;
  return [p[0], p[1] + 4 * h * t * (1 - t), p[2]];
}

/** How far the bobber dips below its float line, `t` seconds into the bite: three quick dips (design §4 03). */
export function bobberDip(biteSec: number): number {
  if (!(biteSec > 0)) return 0;
  const cycle = 0.3; // three dips inside the 900 ms hook window
  if (biteSec > cycle * 3) return 0.03 * Math.max(0, Math.sin((biteSec * 2 * Math.PI) / 0.6)); // then a nervous wobble
  return 0.09 * Math.sin((Math.PI * (biteSec % cycle)) / cycle);
}

/** The bobber at rest: floating on the lure's landing point with a slow bob. */
export function bobberAt(target: Pick<CastTarget, 'aimRad' | 'distanceM'>, timeSec: number, dip: number): Vec3 {
  const p = landingPoint(target);
  return [p[0], WATER_Y + 0.03 + 0.012 * Math.sin(timeSec * 2.4) - dip, p[2]];
}

export interface FightPoseInput {
  target: Pick<CastTarget, 'aimRad' | 'distanceM'>;
  /** 0–1 landed. */
  progress: number;
  /** Seconds since the hook. */
  t: number;
  /** 0–1 through the current run, or null when there's no run. */
  run: number | null;
  /** Whether this species leaps on its runs (trout, bass). */
  leaps: boolean;
  /** Per-fish phase so two fish never swim in step (from the seed). */
  phase: number;
}

export interface FishPose {
  position: Vec3;
  /** Rotation about Y so the snout (+X in the mesh) points along the fish's heading. */
  yaw: number;
  /** Nose-up pitch while leaping. */
  pitch: number;
}

/**
 * The hooked fish: reeled from the landing point toward the dock as `progress` goes 0 → 1, weaving
 * side to side, swinging wider on runs (and leaping, for species that do). It swims at the surface,
 * so the opaque water hides its lower half.
 */
export function fightPose(input: FightPoseInput): FishPose {
  const d = castDir(input.target.aimRad);
  const tip = rodTipFor(input.target.aimRad);
  const perp: Vec3 = [-d[2], 0, d[0]];
  const progress = clamp(Number.isFinite(input.progress) ? input.progress : 0, 0, 1);
  const startDist = Math.max(RIG.nearM, Number.isFinite(input.target.distanceM) ? input.target.distanceM : RIG.nearM);
  const run = input.run === null ? null : clamp(input.run, 0, 1);
  // A run pulls the fish back out a little and swings it wide; it comes back as the run ends.
  const runPull = run === null ? 0 : Math.sin(Math.PI * run);
  const dist = lerp(startDist, RIG.nearM, progress) + runPull * 1.2 * (1 - progress * 0.5);
  const weaveAmp = (0.5 + 0.9 * (1 - progress)) * (1 + 1.2 * runPull);
  const w = input.t * 1.4 + input.phase;
  const side = Math.sin(w) * weaveAmp;
  const x = tip[0] + d[0] * dist + perp[0] * side;
  const z = tip[2] + d[2] * dist + perp[2] * side;
  const leap = run !== null && input.leaps ? Math.max(0, Math.sin(Math.PI * clamp((run - 0.2) / 0.6, 0, 1))) : 0;
  const y = WATER_Y + 0.02 + leap * 0.7;
  // Heading: away from the rod (it's pulling), turned by the weave's sideways speed.
  const sideSpeed = Math.cos(w) * 1.4 * weaveAmp;
  const hx = d[0] * 1.6 + perp[0] * sideSpeed;
  const hz = d[2] * 1.6 + perp[2] * sideSpeed;
  return { position: [x, y, z], yaw: Math.atan2(-hz, hx), pitch: leap * 0.5 };
}

export interface CameraView {
  eye: Vec3;
  look: Vec3;
  fov: number;
}

/**
 * The fishing camera: behind the angler, turned most of the way to the aim so the rod and line stay
 * in view, looking toward `focus` (the bobber or the fish). A far focus pulls the camera forward and
 * zooms in a little, so a fish at 18 m still reads.
 */
export function fishingView(aimRad: number, focus: Vec3 | null): CameraView {
  const d = castDir((Number.isFinite(aimRad) ? aimRad : 0) * 0.6);
  const e = RIG.dockEnd;
  const base: Vec3 = [e[0] - d[0] * RIG.eyeBack - d[2] * RIG.eyeSide, e[1] + RIG.eyeUp, e[2] - d[2] * RIG.eyeBack + d[0] * RIG.eyeSide];
  const ahead: Vec3 = [e[0] + d[0] * 11, WATER_Y - 0.9, e[2] + d[2] * 11];
  if (!focus) return { eye: base, look: ahead, fov: RIG.fov };
  const far = Math.hypot(focus[0] - e[0], focus[2] - e[2]);
  const dolly = clamp((far - 6) * 0.03, 0, 0.3);
  const eye: Vec3 = [lerp(base[0], focus[0], dolly), base[1], lerp(base[2], focus[2], dolly)];
  const look = lerp3(ahead, [focus[0], WATER_Y - 0.4, focus[2]], 0.6);
  return { eye, look, fov: clamp(RIG.fov - Math.max(0, far - 6) * 1.1, 36, RIG.fov) };
}

/** Where the landed fish is held up for the catch result: beside the dock end, in front of the camera. */
export const SHOW_AT: Vec3 = [RIG.dockEnd[0] + 1.2, 0.95, RIG.dockEnd[2]];

/**
 * The catch-result camera: side-on to the fish, far enough back that its length fills
 * `showWidthFrac` of the screen width, and aimed below it so the fish sits in the top part of the
 * screen, above the result card.
 */
export function showView(fishLengthM: number, aspect: number): CameraView {
  const fov = 38;
  const len = clamp(Number.isFinite(fishLengthM) ? fishLengthM : 0.3, 0.05, 2);
  const a = clamp(Number.isFinite(aspect) && aspect > 0 ? aspect : 0.46, 0.3, 2.5);
  const halfV = ((fov / 2) * Math.PI) / 180;
  const halfH = Math.atan(Math.tan(halfV) * a);
  const dist = len / RIG.showWidthFrac / (2 * Math.tan(halfH));
  // Look below the fish so it sits `showTopFrac` from the top instead of at the centre.
  const drop = dist * Math.tan(halfV) * (1 - 2 * RIG.showTopFrac);
  const s = SHOW_AT;
  return { eye: [s[0], s[1] + dist * 0.08, s[2] + dist], look: [s[0], s[1] - drop, s[2]], fov };
}

/** A sagging line from the rod tip `a` to `end`, as `n` points (a quadratic curve). */
export function linePoints(a: Vec3, end: Vec3, sag: number, n: number, out: Float32Array): Float32Array {
  const mid: Vec3 = [(a[0] + end[0]) / 2, (a[1] + end[1]) / 2 - sag, (a[2] + end[2]) / 2];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 1 : i / (n - 1);
    const u = 1 - t;
    out[i * 3] = u * u * a[0] + 2 * u * t * mid[0] + t * t * end[0];
    out[i * 3 + 1] = u * u * a[1] + 2 * u * t * mid[1] + t * t * end[1];
    out[i * 3 + 2] = u * u * a[2] + 2 * u * t * mid[2] + t * t * end[2];
  }
  return out;
}

/** Frame-rate independent smoothing: the fraction to move toward a target this frame. */
export const follow = (dtSec: number, ratePerSec: number) => 1 - Math.exp(-Math.max(0, dtSec) * ratePerSec);
