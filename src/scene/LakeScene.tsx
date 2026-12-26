// The home lake: flat-shaded, vertex-coloured procedural primitives (spec §10), ported from the
// AIN-65 spike. Every prop kind is one InstancedMesh, so the whole scene is 10 draw calls.
import { useFrame } from '@react-three/fiber/native';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { recordFrame, frameStats } from './frameStats';
import { buildIslandLayout, DOCK, GRID, TILE_H, tileHeightAt, type IslandLayout, type Prop } from './islandLayout';
import type { ScenePalette } from './palette';

const layout: IslandLayout = buildIslandLayout();

/** Camera orbit around the island. A slow sway keeps the lake alive without any input. */
export const CAMERA = { azimuth: Math.PI / 4, elevation: 0.62, distance: 27, swayRad: 0.06, swayPeriodS: 24 };

const WATER_Y = -0.22;

/**
 * Flat shading never shares vertices, so every geometry is drawn non-indexed (drawArrays). The
 * Android emulator's GL drops some indexed instanced draws at random; non-indexed ones always draw.
 */
function flat(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geo.index) return geo;
  const out = geo.toNonIndexed();
  geo.dispose();
  return out;
}

function instanced(geo: THREE.BufferGeometry, capacity: number, color: string | null) {
  const mat = new THREE.MeshLambertMaterial({ color: color ?? '#ffffff', flatShading: true });
  const mesh = new THREE.InstancedMesh(flat(geo), mat, capacity);
  mesh.count = 0;
  return mesh;
}

type Meshes = ReturnType<typeof createMeshes>;

function createMeshes(palette: ScenePalette) {
  const tileGeo = new THREE.BoxGeometry(0.98, TILE_H, 0.98);
  tileGeo.translate(0, -TILE_H / 2, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.03, 0.045, 0.16, 5);
  trunkGeo.translate(0, 0.08, 0);
  const pineGeo = new THREE.ConeGeometry(0.14, 0.36, 6);
  pineGeo.translate(0, 0.32, 0);
  const roundGeo = new THREE.IcosahedronGeometry(0.15, 0);
  roundGeo.translate(0, 0.27, 0);
  const rockGeo = new THREE.IcosahedronGeometry(0.09, 0);
  rockGeo.translate(0, 0.03, 0);
  const flowerGeo = new THREE.OctahedronGeometry(0.04, 0);
  flowerGeo.translate(0, 0.06, 0);
  const plankGeo = new THREE.BoxGeometry(0.26, 0.04, 1);
  const postGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.5, 5);
  postGeo.translate(0, -0.2, 0);

  const cap = layout.props.length;
  const rockColor = new THREE.Color(palette.sand).offsetHSL(0, -0.25, -0.22).getStyle();
  const water = new THREE.Mesh(
    flat(new THREE.CircleGeometry(40, 7)),
    new THREE.MeshLambertMaterial({ color: palette.waterShallow, flatShading: true }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_Y;
  const deep = new THREE.Mesh(
    flat(new THREE.RingGeometry(7, 40, 7, 1)),
    new THREE.MeshLambertMaterial({ color: palette.waterDeep, flatShading: true }),
  );
  deep.rotation.x = -Math.PI / 2;
  deep.position.y = WATER_Y + 0.01;

  return {
    water,
    deep,
    tiles: instanced(tileGeo, GRID * GRID, null),
    trunk: instanced(trunkGeo, cap, palette.wood),
    pine: instanced(pineGeo, cap, palette.leaf),
    round: instanced(roundGeo, cap, palette.grass),
    rock: instanced(rockGeo, cap, rockColor),
    flower: instanced(flowerGeo, cap, null),
    plank: instanced(plankGeo, layout.dock.planks.length, palette.wood),
    post: instanced(postGeo, layout.dock.posts.length * 2, palette.wood), // a pair per post
  };
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

function push(mesh: THREE.InstancedMesh, matrix: THREE.Matrix4, color?: THREE.Color) {
  if (mesh.count >= mesh.instanceMatrix.count) return;
  mesh.setMatrixAt(mesh.count, matrix);
  if (color) mesh.setColorAt(mesh.count, color);
  mesh.count++;
}

function addProp(meshes: Meshes, pr: Prop, palette: ScenePalette) {
  _q.setFromAxisAngle(_up, pr.r);
  _p.set(pr.x, tileHeightAt(layout.tiles, pr.x, pr.z), pr.z);
  if (pr.kind === 'rock') _s.set(pr.s * 1.2, pr.s * 0.7, pr.s);
  else _s.setScalar(pr.s);
  _m.compose(_p, _q, _s);
  switch (pr.kind) {
    case 'pine':
      push(meshes.trunk, _m);
      push(meshes.pine, _m);
      break;
    case 'round':
      push(meshes.trunk, _m);
      push(meshes.round, _m);
      break;
    case 'rock':
      push(meshes.rock, _m);
      break;
    case 'flower':
      push(meshes.flower, _m, _c.set(pr.c < 0.5 ? palette.accent : palette.sky));
      break;
  }
}

function fill(meshes: Meshes, palette: ScenePalette) {
  const sand = new THREE.Color(palette.sand);
  const grass = new THREE.Color(palette.grass);
  layout.tiles.forEach((t, i) => {
    _m.compose(_p.set(t.x, t.h, t.z), _q.identity(), _s.set(1, 1 + t.h / TILE_H, 1));
    meshes.tiles.setMatrixAt(i, _m);
    _c.copy(t.edge ? sand : grass);
    if (t.shade) _c.offsetHSL(0, 0, -0.04);
    meshes.tiles.setColorAt(i, _c);
  });
  meshes.tiles.count = layout.tiles.length;

  for (const pr of layout.props) addProp(meshes, pr, palette);

  const yaw = Math.atan2(DOCK.dirX, DOCK.dirZ);
  _q.setFromAxisAngle(_up, yaw + Math.PI / 2);
  for (const pl of layout.dock.planks) push(meshes.plank, _m.compose(_p.set(pl.x, 0.02, pl.z), _q, _s.set(1, 1, pl.len)));
  // Posts stand in pairs on either side of the dock (perpendicular to its direction).
  for (const po of layout.dock.posts) {
    for (const side of [-0.32, 0.32]) {
      _m.compose(_p.set(po.x - DOCK.dirZ * side, 0.04, po.z + DOCK.dirX * side), _q.identity(), _s.setScalar(1));
      push(meshes.post, _m);
    }
  }

  for (const mesh of [meshes.tiles, meshes.trunk, meshes.pine, meshes.round, meshes.rock, meshes.flower, meshes.plank, meshes.post]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
}

function dispose(meshes: Meshes) {
  for (const obj of Object.values(meshes)) {
    obj.geometry.dispose();
    (obj.material as THREE.Material).dispose();
    // Frees the instanceMatrix/instanceColor GPU buffers (a plain Mesh has no dispose()).
    if (obj instanceof THREE.InstancedMesh) obj.dispose();
  }
}

/** `orbit` off hands the camera to another rig (the fishing view). */
export function LakeScene({ palette, orbit = true }: { palette: ScenePalette; orbit?: boolean }) {
  const meshes = useMemo(() => {
    const m = createMeshes(palette);
    fill(m, palette);
    return m;
  }, [palette]);

  useEffect(() => () => dispose(meshes), [meshes]);

  // Runs before R3F renders this frame, so gl.info holds the previous frame's numbers.
  useFrame(({ gl, camera, clock }) => {
    recordFrame(performance.now());
    frameStats.calls = gl.info.render.calls;
    frameStats.triangles = gl.info.render.triangles;
    const ctx = gl.getContext();
    frameStats.bufferW = ctx.drawingBufferWidth;
    frameStats.bufferH = ctx.drawingBufferHeight;
    if (!orbit) return;

    const t = clock.elapsedTime;
    const az = CAMERA.azimuth + Math.sin((t * 2 * Math.PI) / CAMERA.swayPeriodS) * CAMERA.swayRad;
    const { elevation, distance } = CAMERA;
    camera.position.set(
      Math.cos(az) * Math.cos(elevation) * distance,
      Math.sin(elevation) * distance,
      Math.sin(az) * Math.cos(elevation) * distance,
    );
    camera.lookAt(0.3, -0.4, 0.3);
  });

  return (
    <>
      <hemisphereLight args={['#fff6e5', '#7aa3b8', 1.4]} />
      <directionalLight position={[6, 10, 4]} intensity={2.2} />
      <color attach="background" args={[palette.sky]} />
      <primitive object={meshes.water} />
      <primitive object={meshes.deep} />
      <primitive object={meshes.tiles} />
      <primitive object={meshes.trunk} />
      <primitive object={meshes.pine} />
      <primitive object={meshes.round} />
      <primitive object={meshes.rock} />
      <primitive object={meshes.flower} />
      <primitive object={meshes.plank} />
      <primitive object={meshes.post} />
    </>
  );
}
