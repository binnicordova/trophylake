// The fishing rig in the 3D scene: the rod, the line, the bobber, the bite ripple, the aim arc, the
// hooked fish and the fishing camera (design §1, §4 screens 02–05). Six small meshes plus the fish:
// at most 6 draw calls on top of the lake's 10, and 2 of them (the aim) only while aiming.
//
// The rig owns the clock, not the loop: every rendered frame it calls `runtime.tick(dt)` first, so
// the fishing loop pauses with the canvas (backgrounded, another screen on top). It then reads
// `runtime.state` and places everything. Nothing here touches React state per frame (spec §9).
import { useFrame, type RootState } from '@react-three/fiber/native';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { generateFish, speciesTemplate, type Fish } from '../../game/fish';
import { runAt } from '../../game/reel';
import type { CastTarget, FishingState } from '../../game/fishing';
import { FishModel, fishGeometry, fishMaterial } from '../fish';
import { markPerf, marksNear, perfCost, perfMarks, summarizeFrameTimes, type FpsSummary } from '../frameStats';
import {
  bobberAt,
  bobberDip,
  fightPose,
  fishingView,
  follow,
  landingPoint,
  linePoints,
  lureArc,
  RIG,
  rodTipFor,
  SHOW_AT,
  showView,
  WATER_Y,
  type CameraView,
  type Vec3,
} from './rig';

/** What the rig reads from the UI's fishing controller. */
export interface FishingRuntime {
  state: FishingState;
  /** While the player drags on the cast ring: where the throw would land. */
  aim: CastTarget | null;
  /** Called first thing every rendered frame, with the frame time in seconds. */
  tick(dtSec: number): void;
}

export interface FightFrameStats extends FpsSummary {
  speciesId: string;
  /** Draw calls and triangles of the last frame of the fight (gl.info.render). */
  calls: number;
  triangles: number;
  /** Debug: the slowest frames of the fight, with the perf marks next to each. */
  slow?: { ms: number; i: number; marks: string[] }[];
  /** Debug: mean per-frame cost (ms) of the loop tick and the HUD updates inside it. */
  cost?: { tickMs: number; hudMs: number; hudSetsPerFrame: number };
}

export interface FishingRigProps {
  runtime: FishingRuntime;
  /** The fish on the line or waiting on the result card. Changes rarely, so the mesh rebuilds only then. */
  fish: Fish | null;
  /** True while the catch result shows `fish` (landed now, or a saved catch after a relaunch). */
  showing: boolean;
  /** Called when a fight ends, with that fight's frame times (debug fps reporting). */
  onFightFrames?: (stats: FightFrameStats) => void;
}

/** Species that leap on their runs. */
/** The rig's line, bobber base and rings. A scene colour (the scene doesn't read UI tokens). */
const RIG_CREAM = '#FFF7EA';
const LINE_POINTS = 16;
const ARC_POINTS = 14;

function nonIndexed(geo: THREE.BufferGeometry) {
  if (!geo.index) return geo;
  const out = geo.toNonIndexed();
  geo.dispose();
  return out;
}

function createRigMeshes() {
  const [bx, by, bz] = RIG.rodButt;
  const [tx, ty, tz] = RIG.rodTip;
  const rodVec = new THREE.Vector3(tx - bx, ty - by, tz - bz);
  const rodGeo = new THREE.CylinderGeometry(0.012, 0.028, rodVec.length(), 5);
  const rod = new THREE.Mesh(nonIndexed(rodGeo), new THREE.MeshLambertMaterial({ color: '#5A3A26', flatShading: true }));
  placeRod(rod, [tx, ty, tz]);

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINE_POINTS * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: RIG_CREAM }));
  line.frustumCulled = false;

  // A two-tone bobber: ember top, cream bottom, flat-shaded by vertex colour.
  const bobGeo = nonIndexed(new THREE.IcosahedronGeometry(0.09, 1));
  const pos = bobGeo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const top = new THREE.Color('#E8533A');
  const bottom = new THREE.Color(RIG_CREAM);
  for (let f = 0; f < pos.count; f += 3) {
    const cy = (pos.getY(f) + pos.getY(f + 1) + pos.getY(f + 2)) / 3;
    const c = cy > 0 ? top : bottom;
    for (let k = 0; k < 3; k++) c.toArray(colors, (f + k) * 3);
  }
  bobGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  bobGeo.scale(1, 1.25, 1);
  // Same material variant as FishModel (Lambert, vertex colours, flat, double-sided), so the bobber
  // hanging at the rod tip on the idle dock compiles the fish's shader program at startup instead
  // of on the first frame of the first fight.
  const bobber = new THREE.Mesh(bobGeo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }));

  const ripple = new THREE.Mesh(
    new THREE.RingGeometry(0.82, 1, 24),
    new THREE.MeshBasicMaterial({ color: RIG_CREAM, transparent: true, depthWrite: false }),
  );
  ripple.rotation.x = -Math.PI / 2;
  ripple.visible = false;
  ripple.frustumCulled = false;

  const target = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.56, 24),
    new THREE.MeshBasicMaterial({ color: RIG_CREAM, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  target.rotation.x = -Math.PI / 2;
  target.visible = false;
  target.frustumCulled = false;

  const arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_POINTS * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const arc = new THREE.Points(arcGeo, new THREE.PointsMaterial({ color: RIG_CREAM, size: 7, sizeAttenuation: false }));
  arc.frustumCulled = false;
  arc.visible = false;

  // A fish drawn only on the warm-up frames, so the shared fish material's program compiles at
  // startup with the exact attribute layout of a real fish, not on the first hook.
  const warmFish = new THREE.Mesh(fishGeometry(generateFish(1, 'bluegill')), fishMaterial());
  warmFish.visible = false;
  warmFish.frustumCulled = false; // a culled warm-up draw compiles nothing

  return { rod, line, bobber, ripple, target, arc, warmFish };
}

type RigMeshes = ReturnType<typeof createRigMeshes>;

const _v = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);

/** Points the rod (a Y-up cylinder centred on its midpoint) from the butt to `tip`. */
function placeRod(rod: THREE.Mesh, tip: Vec3) {
  const b = RIG.rodButt;
  rod.position.set((b[0] + tip[0]) / 2, (b[1] + tip[1]) / 2, (b[2] + tip[2]) / 2);
  rod.quaternion.setFromUnitVectors(_yAxis, _v.set(tip[0] - b[0], tip[1] - b[1], tip[2] - b[2]).normalize());
}

function setView(cur: { eye: THREE.Vector3; look: THREE.Vector3; fov: number }, view: CameraView, k: number) {
  cur.eye.lerp(_v.set(view.eye[0], view.eye[1], view.eye[2]), k);
  cur.look.lerp(_v.set(view.look[0], view.look[1], view.look[2]), k);
  cur.fov += (view.fov - cur.fov) * k;
}

/** Seconds since the bite cue, for the bobber dips and ripple pulses. */
const biteClock = (s: FishingState) => (s.phase === 'bite' ? s.t : -1);

interface RigFrame {
  eye: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  placed: boolean;
  lastAim: number;
  rodAim: number;
  splashAt: number;
  /** Frames drawn so far, up to the warm-up count. */
  warm: number;
  /** Debug: shader programs alive on the last frame (gl.info.programs). */
  programs: number;
  /** Debug: Hermes GC count and total GC time (s) at the last frame. */
  gcs: number;
  gcTime: number;
  /** Frames since the last GC probe. */
  gcProbe: number;
  fight: { times: number[]; ends: number[]; last: number; speciesId: string } | null;
}

interface RigFrameArgs {
  three: RootState;
  delta: number;
  runtime: FishingRuntime;
  meshes: RigMeshes;
  frame: RigFrame;
  fishGroup: THREE.Group | null;
  fish: Fish | null;
  showing: boolean;
  onFight: ((stats: FightFrameStats) => void) | undefined;
}

function frameRig({ three, delta, runtime, meshes, frame, fishGroup, fish, showing, onFight }: RigFrameArgs) {
  const { clock, gl, size } = three;
  const camera = three.camera as THREE.PerspectiveCamera;
  const prevPhase = runtime.state.phase;
  // Debug GC probe: only after a slow frame (or every 60th), since the stats object it reads is
  // itself per-frame garbage that brought the next GC closer.
  if (perfMarks.on && (delta > 0.024 || ++frame.gcProbe >= 60)) {
    frame.gcProbe = 0;
    const hs = (globalThis as { HermesInternal?: { getInstrumentedStats?: () => Record<string, number> } }).HermesInternal?.getInstrumentedStats?.();
    if (hs && hs.js_numGCs !== frame.gcs) {
      if (frame.gcs >= 0) markPerf(`gc:+${(hs.js_numGCs ?? 0) - frame.gcs}:${Math.round(((hs.js_gcTime ?? 0) - frame.gcTime) * 1000)}ms:heap${Math.round((hs.js_heapSize ?? 0) / 1e6)}MB`);
      frame.gcs = hs.js_numGCs ?? 0;
      frame.gcTime = hs.js_gcTime ?? 0;
    }
    const programs = gl.info.programs?.length ?? 0;
    if (programs !== frame.programs) {
      const list = gl.info.programs ?? [];
      const newest = list[list.length - 1] as { name?: string; cacheKey?: string } | undefined;
      markPerf(`programs:${frame.programs}->${programs}:${newest?.name ?? '?'}`);
      if (frame.programs > 0) console.log(`TL_PROGRAM ${newest?.name} ${newest?.cacheKey}`);
    }
    frame.programs = programs;
  }
  const tickStart = perfMarks.on ? performance.now() : 0;
  runtime.tick(delta);
  if (perfMarks.on) {
    const ms = performance.now() - tickStart;
    if (ms > 4) markPerf(`tick:${Math.round(ms)}ms`);
    perfCost.tickMs += ms;
  }
  const s = runtime.state;
  const now = clock.elapsedTime;
  const k = follow(delta, 3.2);

  // Fight-only frame times, so the device report measures the hooked fish with the wiggle running.
  // Only collected when someone listens (debug builds).
  if (s.phase === 'fighting' && onFight) {
    const t = performance.now();
    if (!frame.fight) {
      frame.fight = { times: [], ends: [], last: t, speciesId: s.fish.speciesId };
      Object.assign(perfCost, { tickMs: 0, hudMs: 0, hudSets: 0 });
    }
    else {
      frame.fight.times.push(t - frame.fight.last);
      frame.fight.ends.push(t);
      frame.fight.last = t;
    }
  } else if (frame.fight) {
    const done = frame.fight;
    frame.fight = null;
    const slow = perfMarks.on
      ? done.times
          .map((ms, i) => ({ ms, i }))
          .sort((a, b) => b.ms - a.ms)
          .slice(0, 6)
          .map(({ ms, i }) => ({ ms: Math.round(ms), i, marks: marksNear(done.ends[i] as number, ms) }))
      : undefined;
    onFight?.({
      ...summarizeFrameTimes(done.times),
      speciesId: done.speciesId,
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      slow,
      cost: perfMarks.on
        ? {
            tickMs: Math.round((perfCost.tickMs / Math.max(1, done.times.length)) * 100) / 100,
            hudMs: Math.round((perfCost.hudMs / Math.max(1, done.times.length)) * 100) / 100,
            hudSetsPerFrame: Math.round((perfCost.hudSets / Math.max(1, done.times.length)) * 10) / 10,
          }
        : undefined,
    });
  }
  if (prevPhase === 'casting' && s.phase !== 'casting') frame.splashAt = now;

  const { rod, line, bobber, ripple, target, arc } = meshes;
  const aim = runtime.aim;
  const castTarget = 'target' in s ? s.target : null;
  if (castTarget) frame.lastAim = castTarget.aimRad;
  else if (aim) frame.lastAim = aim.aimRad;
  // The rod swings toward the aim (smoothly, so a new cast doesn't snap it round).
  frame.rodAim += (frame.lastAim - frame.rodAim) * follow(delta, 8);
  const tip = rodTipFor(frame.rodAim);
  placeRod(rod, tip);

  // The aim preview: a dotted arc to a ring on the water while the player drags.
  target.visible = arc.visible = s.phase === 'idle' && aim !== null && !showing;
  if (target.visible && aim) {
    arc.position.set(0, 0, 0);
    const end = landingPoint(aim);
    target.position.set(end[0], WATER_Y + 0.02, end[2]);
    const arr = (arc.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
    for (let i = 0; i < ARC_POINTS; i++) {
      const p = lureArc(aim, (i + 1) / (ARC_POINTS + 1));
      arr[i * 3] = p[0];
      arr[i * 3 + 1] = p[1];
      arr[i * 3 + 2] = p[2];
    }
    arc.geometry.getAttribute('position').needsUpdate = true;
  }

  // The bobber and the line's far end.
  let lineEnd: Vec3 | null = null;
  let sag = 0.05;
  let focus: Vec3 | null = null;
  bobber.visible = false;
  if (s.phase === 'casting') {
    const p = lureArc(s.target, s.t / s.flightSec);
    bobber.visible = true;
    bobber.position.set(p[0], p[1], p[2]);
    lineEnd = p;
    sag = 0.02;
    focus = landingPoint(s.target);
  } else if (s.phase === 'waiting' || s.phase === 'bite') {
    const p = bobberAt(s.target, now, bobberDip(biteClock(s)));
    bobber.visible = true;
    bobber.position.set(p[0], p[1], p[2]);
    lineEnd = p;
    sag = 0.25 + s.target.distanceM * 0.03;
    focus = p;
  } else if (s.phase === 'idle' && !showing) {
    // The lure hangs from the rod tip, ready to cast.
    bobber.visible = true;
    bobber.position.set(tip[0], tip[1] - 0.35, tip[2]);
    lineEnd = [tip[0], tip[1] - 0.3, tip[2]];
    sag = 0;
  }

  // Ripple rings: one on the splash, then a pulse every 600 ms while the fish bites.
  const bite = biteClock(s);
  const rippleAge = bite >= 0 ? bite % 0.6 : now - frame.splashAt;
  ripple.visible = castTarget !== null && rippleAge >= 0 && rippleAge < 0.6 && s.phase !== 'fighting';
  if (ripple.visible && castTarget) {
    const p = landingPoint(castTarget);
    const u = rippleAge / 0.6;
    ripple.position.set(p[0], WATER_Y + 0.015, p[2]);
    ripple.scale.setScalar(0.15 + 0.6 * u);
    (ripple.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - u);
  }

  // The fish: on the line during the fight, held up beside the dock on the result card.
  const g = fishGroup;
  if (g) {
    g.visible = fish !== null && (s.phase === 'fighting' || showing);
    if (s.phase === 'fighting') {
      const run = runAt(s.setup, s.reel.t);
      const pose = fightPose({
        target: s.target,
        progress: s.reel.progress,
        t: s.reel.t,
        run: run ? (s.reel.t - run.startSec) / Math.max(0.01, run.endSec - run.startSec) : null,
        leaps: speciesTemplate(s.fish.speciesId)?.leaps ?? false,
        phase: (s.fish.seed % 628) / 100,
      });
      g.position.set(pose.position[0], pose.position[1], pose.position[2]);
      g.rotation.set(0, pose.yaw, pose.pitch, 'YXZ');
      g.scale.setScalar(RIG.fightScale);
      // The line meets the fish's mouth: half its drawn length ahead along the heading.
      const half = (s.fish.lengthCm / 200) * RIG.fightScale;
      lineEnd = [pose.position[0] + Math.cos(pose.yaw) * half, pose.position[1] + 0.03, pose.position[2] - Math.sin(pose.yaw) * half];
      sag = 0.02 + 0.08 * (1 - s.reel.tension);
      focus = pose.position;
    } else if (showing && fish) {
      g.position.set(SHOW_AT[0], SHOW_AT[1], SHOW_AT[2]);
      g.rotation.set(0, Math.sin(now * 0.6) * 0.35, 0.12 * Math.sin(now * 0.9), 'YXZ');
      g.scale.setScalar(1);
      lineEnd = [SHOW_AT[0] + (fish.lengthCm / 200) * Math.cos(g.rotation.y), SHOW_AT[1] + 0.05, SHOW_AT[2] - (fish.lengthCm / 200) * Math.sin(g.rotation.y)];
      sag = 0.04;
    }
  }

  line.visible = lineEnd !== null;
  if (lineEnd) {
    const attr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
    linePoints(tip, lineEnd, sag, LINE_POINTS, attr.array as Float32Array);
    attr.needsUpdate = true;
  }

  // Warm-up: draw every rig material on the first frames (under the opaque water, so nothing shows),
  // so their shader programs compile at startup rather than on the first cast, splash or aim.
  meshes.warmFish.visible = false;
  if (frame.warm < 2) {
    frame.warm++;
    for (const m of [ripple, target, meshes.warmFish]) {
      m.visible = true;
      m.position.set(RIG.dockEnd[0] + 6, WATER_Y - 3, RIG.dockEnd[2]);
    }
    arc.visible = true;
    arc.position.set(0, -10, 0); // its points are absolute; this sinks them for the warm-up
  }

  // The camera: the fishing view (following the bobber or fish), or the catch-result view.
  const view = showing && fish ? showView(fish.lengthCm / 100, size.width / Math.max(1, size.height)) : fishingView(frame.lastAim, focus);
  if (!frame.placed) {
    frame.eye.set(view.eye[0], view.eye[1], view.eye[2]);
    frame.look.set(view.look[0], view.look[1], view.look[2]);
    frame.fov = view.fov;
    frame.placed = true;
  } else setView(frame, view, k);
  camera.position.copy(frame.eye);
  camera.lookAt(frame.look);
  if (Math.abs(camera.fov - frame.fov) > 0.01) {
    camera.fov = frame.fov;
    camera.updateProjectionMatrix();
  }
}

export function FishingRig({ runtime, fish, showing, onFightFrames }: FishingRigProps) {
  const meshes: RigMeshes = useMemo(() => createRigMeshes(), []);
  const fishGroup = useRef<THREE.Group>(null);
  const frame = useRef<RigFrame>({ eye: new THREE.Vector3(), look: new THREE.Vector3(), fov: RIG.fov, placed: false, lastAim: 0, rodAim: 0, splashAt: -10, warm: 0, programs: 0, gcs: -1, gcTime: 0, gcProbe: 0, fight: null });
  const onFightRef = useRef(onFightFrames);

  useEffect(() => {
    onFightRef.current = onFightFrames;
  }, [onFightFrames]);

  useEffect(
    () => () => {
      for (const m of Object.values(meshes)) {
        m.geometry.dispose();
        // The shared fish material lives for the whole app session (see fishMaterial).
        if (m.material !== fishMaterial()) (m.material as THREE.Material).dispose();
      }
    },
    [meshes],
  );

  // The frame work lives outside the component: it mutates three.js objects, which React's
  // compiler rules forbid in a component body.
  useFrame((three, delta) =>
    frameRig({ three, delta, runtime, meshes, frame: frame.current, fishGroup: fishGroup.current, fish, showing, onFight: onFightRef.current }),
  );
  return (
    <>
      <primitive object={meshes.rod} />
      <primitive object={meshes.line} />
      <primitive object={meshes.bobber} />
      <primitive object={meshes.ripple} />
      <primitive object={meshes.target} />
      <primitive object={meshes.arc} />
      <primitive object={meshes.warmFish} dispose={null} />
      <group ref={fishGroup} visible={false}>
        {fish && <FishModel fish={fish} amplitude={0.06} />}
      </group>
    </>
  );
}
