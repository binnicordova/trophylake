// Pure layout for the home lake: an 8×8 low-poly island with a sand ring, props and a dock.
// Ported from the AIN-65 spike. No three.js here, so it runs in Jest and stays deterministic.
import { createRng } from '../game/rng';

export const GRID = 8;
export const TILE_H = 0.3;
/** The home island always looks the same; Today's Lake seeds its own layout later. */
export const HOME_SEED = 'home-island-v1';
export const HOME_PROP_COUNT = 160;

export type PropKind = 'pine' | 'round' | 'rock' | 'flower';

export interface Tile {
  /** Tile centre. */
  x: number;
  z: number;
  /** Raised height of the tile top above the water line base. */
  h: number;
  edge: boolean;
  /** Checkerboard shade for grass tiles. */
  shade: boolean;
}

export interface Prop {
  kind: PropKind;
  x: number;
  z: number;
  /** Scale. */
  s: number;
  /** Y rotation in radians. */
  r: number;
  /** 0..1 colour pick for flowers. */
  c: number;
}

export interface Plank {
  x: number;
  z: number;
  /** Plank length along the dock. */
  len: number;
}

export interface IslandLayout {
  tiles: Tile[];
  props: Prop[];
  dock: { planks: Plank[]; posts: { x: number; z: number }[] };
}

export function tileIndex(gx: number, gz: number) {
  return gx * GRID + gz;
}

function buildTiles(): Tile[] {
  const tiles: Tile[] = [];
  for (let gx = 0; gx < GRID; gx++) {
    for (let gz = 0; gz < GRID; gz++) {
      const edge = gx === 0 || gz === 0 || gx === GRID - 1 || gz === GRID - 1;
      const h = edge ? 0 : (gx * 7 + gz * 3) % 5 === 0 ? 0.12 : 0.05;
      tiles.push({ x: gx - GRID / 2 + 0.5, z: gz - GRID / 2 + 0.5, h, edge, shade: !edge && (gx + gz) % 2 === 0 });
    }
  }
  return tiles;
}

/** The dock runs from the sand ring on the +x side out over the water, seen side-on from the camera. */
export const DOCK = { startX: 3.4, startZ: 1.5, dirX: 1, dirZ: 0, planks: 8, step: 0.3 };

function buildDock(): IslandLayout['dock'] {
  const planks: Plank[] = [];
  const posts: { x: number; z: number }[] = [];
  for (let i = 0; i < DOCK.planks; i++) {
    const d = i * DOCK.step;
    planks.push({ x: DOCK.startX + DOCK.dirX * d, z: DOCK.startZ + DOCK.dirZ * d, len: 0.7 });
    if (i % 3 === 2) posts.push({ x: DOCK.startX + DOCK.dirX * d, z: DOCK.startZ + DOCK.dirZ * d });
  }
  return { planks, posts };
}

function onDock(x: number, z: number) {
  // Keep props off the dock's footing on the sand ring.
  return x > 3 && Math.abs(z - DOCK.startZ) < 0.6;
}

export function buildIslandLayout(seed: string = HOME_SEED, propCount: number = HOME_PROP_COUNT): IslandLayout {
  const rng = createRng(seed);
  const kinds: PropKind[] = ['pine', 'pine', 'round', 'rock', 'flower', 'flower'];
  const props: Prop[] = [];
  let guard = 0;
  while (props.length < propCount && guard++ < propCount * 20) {
    const kind = rng.pick(kinds);
    // Trees stay off the sand ring; rocks and flowers may sit on it.
    const span = kind === 'flower' || kind === 'rock' ? GRID : GRID - 2;
    const x = (rng.next() - 0.5) * span * 0.96;
    const z = (rng.next() - 0.5) * span * 0.96;
    const s = 0.7 + rng.next() * 0.6;
    const r = rng.next() * Math.PI * 2;
    const c = rng.next();
    if (onDock(x, z)) continue;
    props.push({ kind, x, z, s, r, c });
  }
  return { tiles: buildTiles(), props, dock: buildDock() };
}

export function tileHeightAt(tiles: readonly Tile[], x: number, z: number) {
  const gx = Math.min(GRID - 1, Math.max(0, Math.floor(x + GRID / 2)));
  const gz = Math.min(GRID - 1, Math.max(0, Math.floor(z + GRID / 2)));
  return tiles[tileIndex(gx, gz)]?.h ?? 0;
}
