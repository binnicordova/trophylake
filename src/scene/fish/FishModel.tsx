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
  const material = useMemo(
    () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }),
    [],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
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
  return <mesh {...mesh} geometry={geometry} material={material} scale={s} />;
}
