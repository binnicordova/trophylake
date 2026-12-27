// A generated fish as one mesh (one draw call): flat Lambert with vertex colours, no textures.
// The swim wiggle runs on the CPU in useFrame (about 900 vertices), and only while `swim` is on.
import { useFrame, type ThreeElements } from '@react-three/fiber/native';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Fish } from '../../game/fish';
import { buildFishMesh, wiggle } from './fishMesh';

export type FishModelProps = Omit<ThreeElements['mesh'], 'geometry' | 'material'> & {
  fish: Fish;
  /** Run the swim wiggle. Off for still shots (share cards, photo mode under Reduce motion). */
  swim?: boolean;
  /** Tail swing, in fish lengths. */
  amplitude?: number;
  /** Scale the 1-unit mesh to the fish's real length in metres. Default true. */
  lifeSize?: boolean;
};

let sharedMaterial: THREE.MeshLambertMaterial | null = null;

/**
 * The one material every fish uses. It's never disposed, so its shader program compiles once per
 * app session (the fishing rig draws a warm-up fish at startup) instead of at every hook: a
 * per-fish material was freed with each caught fish and recompiled on the next hook, a 40–100 ms
 * frame on the Samsung and the emulator.
 */
export function fishMaterial(): THREE.MeshLambertMaterial {
  sharedMaterial ??= new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  return sharedMaterial;
}

/** A static geometry for `fish` (positions and vertex colours), e.g. for a warm-up draw. */
export function fishGeometry(fish: Fish): THREE.BufferGeometry {
  const data = buildFishMesh(fish);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(data.positions.slice(), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
  return geo;
}

export function FishModel({ fish, swim = true, amplitude = 0.05, lifeSize = true, ...mesh }: FishModelProps) {
  const data = useMemo(() => buildFishMesh(fish), [fish]);
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    // Rewritten every frame while the fish swims, so hint GL that it's dynamic.
    geo.setAttribute('position', new THREE.BufferAttribute(data.positions.slice(), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
    geo.computeBoundingSphere();
    // The wiggle moves vertices sideways; grow the bounds so the fish is never culled mid-swing.
    if (geo.boundingSphere) geo.boundingSphere.radius += amplitude;
    return geo;
  }, [data, amplitude]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  // Turning the swim off (Reduce motion, photo mode) restores the rest pose instead of freezing mid-bend.
  useEffect(() => {
    if (swim) return;
    const attr = geometry.getAttribute('position') as THREE.BufferAttribute;
    (attr.array as Float32Array).set(data.positions);
    attr.needsUpdate = true;
  }, [swim, geometry, data]);

  useFrame(({ clock }) => {
    if (!swim) return;
    const attr = geometry.getAttribute('position') as THREE.BufferAttribute;
    wiggle(data.positions, attr.array as Float32Array, clock.elapsedTime, amplitude);
    attr.needsUpdate = true;
  });

  const s = lifeSize ? Math.max(0.05, fish.lengthCm / 100) : 1;
  // dispose={null}: R3F would otherwise dispose the shared material with the mesh. The geometry is
  // disposed by the effect above.
  return <mesh {...mesh} geometry={geometry} material={fishMaterial()} scale={s} dispose={null} />;
}
