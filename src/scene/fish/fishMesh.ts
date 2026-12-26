// The low-poly fish mesh (design §3): one non-indexed triangle list with a flat colour per face,
// built from a generated `Fish`. No textures: the pattern genes paint faces of the (u, v) body grid.
//
// Pure (no three.js), so tests can pin the triangle budget and the colours. `FishModel.tsx` turns it
// into a BufferGeometry and runs `wiggle` in useFrame.
//
// Units: the whole fish is 1 long along X, snout at +0.5, tail tip at -0.5. Y is up, Z is the
// fish's left side. Scale by the real length (`lengthCm / 100` metres).
import type { Fish } from '../../game/fish';
import { createRng, type Rng } from '../../game/rng';

export const FISH_RINGS = 12;
export const FISH_SIDES = 10;
/** Body + caps (240) + fins + eyes + barbels. The design's reference fish is about 302. */
export const FISH_MAX_TRIANGLES = 302;

/** Snout and peduncle (where the tail fin starts) along X. */
const SNOUT_X = 0.5;
const PEDUNCLE_X = -0.32;
const TAIL_X = -0.5;

/** Body profile stations: u (0 snout → 1 peduncle), height and width (× depth, × girth), centre y (× depth). */
const PROFILE: readonly (readonly [number, number, number, number])[] = [
  [0, 0.12, 0.12, -0.03],
  [0.12, 0.64, 0.7, 0],
  [0.32, 0.98, 1, 0.02],
  [0.55, 1, 0.92, 0.02],
  [0.8, 0.55, 0.5, 0],
  [1, 0.2, 0.22, 0],
];

/** Season 1 accent, for ember spots. Eyes use the UI ink colour. */
const EMBER = '#FF7A3D';
const EYE = '#1E2A32';
/** Each face gets ±1.75% lightness so the facets read (design §3). */
const JITTER = 0.0175;

export interface FishMeshData {
  /** xyz per vertex, 3 vertices per triangle. Rest pose: `wiggle` reads this, never writes it. */
  positions: Float32Array;
  /** Linear-space rgb per vertex (three.js vertex colours are linear). Same for a face's 3 vertices. */
  colors: Float32Array;
  triangleCount: number;
}

type Vec3 = readonly [number, number, number];
type Rgb = readonly [number, number, number];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const frac = (v: number) => v - Math.floor(v);

function hexToRgb(hex: string): Rgb {
  const n = /^#[0-9a-f]{6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : 0x808080;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** sRGB → linear, per channel (the exact piecewise curve three.js uses). */
export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Linear interpolation over the profile stations. */
function profileAt(u: number): { h: number; w: number; cy: number } {
  for (let i = 1; i < PROFILE.length; i++) {
    const [u1, h1, w1, c1] = PROFILE[i] as (typeof PROFILE)[number];
    const [u0, h0, w0, c0] = PROFILE[i - 1] as (typeof PROFILE)[number];
    if (u <= u1) {
      const t = (u - u0) / (u1 - u0);
      return { h: h0 + (h1 - h0) * t, w: w0 + (w1 - w0) * t, cy: c0 + (c1 - c0) * t };
    }
  }
  const last = PROFILE[PROFILE.length - 1] as (typeof PROFILE)[number];
  return { h: last[1], w: last[2], cy: last[3] };
}

interface Palette {
  base: Rgb;
  belly: Rgb;
  pattern: Rgb;
  fin: Rgb;
  ember: Rgb;
  eye: Rgb;
}

/**
 * The colour of a body face from its place on the (u, v) grid: u runs snout → peduncle, v runs back
 * (0) → belly (1). `ring` and `side` pick the face's quad, `half` which of its two triangles.
 */
function bodyColor(fish: Fish, p: Palette, u: number, v: number, ring: number, side: number, half: number, spots: ReadonlySet<number>): Rgb {
  const { patternDensity: density } = fish.genes;
  // isFish only checks it's finite: 0 would paint the whole body, a negative value nothing.
  const scale = clamp(Number.isFinite(fish.genes.patternScale) ? fish.genes.patternScale : 1, 0.5, 1.5);
  const ground = v > 0.64 ? p.belly : v > 0.56 ? mix(p.base, p.belly, 0.5) : p.base;
  const cell = ring * FISH_SIDES + side;
  const bars = Math.round(4 + clamp(density, 0, 1) * 4);
  switch (fish.genes.pattern) {
    case 'barred':
      return v < 0.74 && u > 0.12 && frac(((u - 0.12) / 0.88) * bars) < 0.38 / scale ? p.pattern : ground;
    case 'striped':
      return v > 0.42 && v < 0.58 && u > 0.08 ? p.pattern : ground;
    case 'tiger':
      return v < 0.8 && u > 0.1 && frac((u + v * 0.35) * bars * 0.8) < 0.3 / scale ? p.pattern : ground;
    case 'speckled':
    case 'spotted':
    case 'leopard':
      // One triangle per spot, so spots stay small on the coarse grid.
      return v < 0.82 && spots.has(cell * 2 + half) ? p.pattern : ground;
    case 'ember_spotted':
      // An ember face with its quad's other face as a dark halo.
      return v < 0.72 && (spots.has(cell * 2) || spots.has(cell * 2 + 1)) ? (half === 0 ? p.ember : p.pattern) : ground;
    case 'mottled':
      return spots.has((Math.floor(ring / 2) * FISH_SIDES + Math.floor(side / 2) * 2) * 2) ? mix(ground, p.pattern, 0.6) : ground;
    default:
      // 'plain', and any pattern a newer bundle added.
      return ground;
  }
}

/** Which body triangles (quad × 2 + half) carry a spot, drawn once per fish from its seed. */
function spotCells(fish: Fish, rng: Rng): Set<number> {
  const odds: Record<string, number> = { speckled: 0.12, spotted: 0.08, leopard: 0.14, ember_spotted: 0.07, mottled: 0.4 };
  const base = odds[fish.genes.pattern] ?? 0;
  const chance = base * (0.6 + 0.8 * clamp(fish.genes.patternDensity, 0, 1));
  const out = new Set<number>();
  for (let t = 0; t < (FISH_RINGS - 1) * FISH_SIDES * 2; t++) if (rng.next() < chance) out.add(t);
  return out;
}

class Builder {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  constructor(private readonly rng: Rng) {}

  tri(a: Vec3, b: Vec3, c: Vec3, color: Rgb) {
    const j = 1 + (this.rng.next() * 2 - 1) * JITTER;
    const rgb = color.map((ch) => srgbToLinear(clamp(ch * j, 0, 1)));
    for (const v of [a, b, c]) {
      this.pos.push(v[0], v[1], v[2]);
      this.col.push(rgb[0] as number, rgb[1] as number, rgb[2] as number);
    }
  }
}

/** Builds the mesh for one fish. The same fish always gives the same mesh. */
export function buildFishMesh(fish: Fish): FishMeshData {
  const { depth, girth, tail } = fish.genes.body;
  const d = clamp(Number.isFinite(depth) ? depth : 0.3, 0.08, 0.7);
  const g = clamp(Number.isFinite(girth) ? girth : 0.15, 0.05, 0.4);
  const c = fish.genes.colors;
  const palette: Palette = {
    base: hexToRgb(c.base),
    belly: hexToRgb(c.belly),
    pattern: hexToRgb(c.pattern),
    fin: mix(hexToRgb(c.fin), hexToRgb(c.pattern), 0.25),
    ember: hexToRgb(EMBER),
    eye: hexToRgb(EYE),
  };
  const rng = createRng(`mesh:${fish.seed >>> 0}`);
  const spots = spotCells(fish, rng);
  const b = new Builder(rng);

  // Rings of the body.
  const rings: Vec3[][] = [];
  const ringU: number[] = [];
  for (let i = 0; i < FISH_RINGS; i++) {
    const u = i / (FISH_RINGS - 1);
    const { h, w, cy } = profileAt(u);
    const x = SNOUT_X + (PEDUNCLE_X - SNOUT_X) * u;
    const ring: Vec3[] = [];
    for (let j = 0; j < FISH_SIDES; j++) {
      const a = (j / FISH_SIDES) * Math.PI * 2;
      ring.push([x, cy * d + (Math.cos(a) * h * d) / 2, (Math.sin(a) * w * g) / 2]);
    }
    rings.push(ring);
    ringU.push(u);
  }
  const vOf = (j: number) => (1 - Math.cos(((j + 0.5) / FISH_SIDES) * Math.PI * 2)) / 2;

  for (let i = 0; i < FISH_RINGS - 1; i++) {
    const r0 = rings[i] as Vec3[];
    const r1 = rings[i + 1] as Vec3[];
    const u = ((ringU[i] as number) + (ringU[i + 1] as number)) / 2;
    for (let j = 0; j < FISH_SIDES; j++) {
      const k = (j + 1) % FISH_SIDES;
      const v = vOf(j);
      b.tri(r0[j] as Vec3, r1[j] as Vec3, r1[k] as Vec3, bodyColor(fish, palette, u, v, i, j, 0, spots));
      b.tri(r0[j] as Vec3, r1[k] as Vec3, r0[k] as Vec3, bodyColor(fish, palette, u, v, i, j, 1, spots));
    }
  }

  // Snout and peduncle caps.
  const first = rings[0] as Vec3[];
  const last = rings[FISH_RINGS - 1] as Vec3[];
  const snout: Vec3 = [SNOUT_X + 0.02, (PROFILE[0] as (typeof PROFILE)[number])[3] * d, 0];
  const pedCentre: Vec3 = [PEDUNCLE_X, 0, 0];
  for (let j = 0; j < FISH_SIDES; j++) {
    const k = (j + 1) % FISH_SIDES;
    const v = vOf(j);
    b.tri(snout, first[j] as Vec3, first[k] as Vec3, v > 0.6 ? palette.belly : palette.base);
    b.tri(pedCentre, last[k] as Vec3, last[j] as Vec3, palette.fin);
  }

  // Tail fin.
  const tailH = d * 0.55;
  const pedH = d * 0.06;
  const top: Vec3 = [PEDUNCLE_X + 0.01, pedH, 0];
  const bottom: Vec3 = [PEDUNCLE_X + 0.01, -pedH, 0];
  const mid: Vec3 = [PEDUNCLE_X + 0.01, 0, 0];
  if (tail === 'forked') {
    const notch: Vec3 = [TAIL_X + 0.09, 0, 0];
    b.tri(top, [TAIL_X, tailH, 0], notch, palette.fin);
    b.tri(top, notch, mid, palette.fin);
    b.tri(bottom, notch, [TAIL_X, -tailH, 0], palette.fin);
    b.tri(bottom, mid, notch, palette.fin);
  } else if (tail === 'square') {
    b.tri(top, [TAIL_X, tailH * 0.85, 0], [TAIL_X, -tailH * 0.85, 0], palette.fin);
    b.tri(top, [TAIL_X, -tailH * 0.85, 0], bottom, palette.fin);
  } else {
    // 'rounded', and any newer shape: a fan.
    const steps = 5;
    let prev: Vec3 | null = null;
    for (let s = 0; s <= steps; s++) {
      const a = -1.1 + (2.2 * s) / steps;
      const p: Vec3 = [PEDUNCLE_X - Math.cos(a) * (PEDUNCLE_X - TAIL_X), Math.sin(a) * tailH * 0.8, 0];
      if (prev) b.tri(mid, prev, p, palette.fin);
      prev = p;
    }
  }

  // Dorsal, anal and pectoral fins.
  const at = (u: number) => ({ x: SNOUT_X + (PEDUNCLE_X - SNOUT_X) * u, ...profileAt(u) });
  const dorsalA = at(0.3);
  const dorsalB = at(0.64);
  const dTop = (s: ReturnType<typeof at>) => s.cy * d + (s.h * d) / 2;
  const dorsalApex: Vec3 = [at(0.5).x, dTop(at(0.4)) + d * 0.3, 0];
  b.tri([dorsalA.x, dTop(dorsalA) - 0.004, 0], dorsalApex, [at(0.5).x, dTop(at(0.5)) - 0.004, 0], palette.fin);
  b.tri([at(0.5).x, dTop(at(0.5)) - 0.004, 0], dorsalApex, [dorsalB.x, dTop(dorsalB) - 0.004, 0], palette.fin);
  const anal = at(0.74);
  const aBottom = anal.cy * d - (anal.h * d) / 2;
  b.tri([anal.x + 0.05, aBottom + 0.004, 0], [anal.x - 0.06, aBottom - d * 0.2, 0], [anal.x - 0.08, aBottom + 0.004, 0], palette.fin);
  const pec = at(0.24);
  for (const z of [1, -1]) {
    const zs = (pec.w * g * 0.5 - 0.003) * z;
    const py = pec.cy * d - pec.h * d * 0.18;
    b.tri([pec.x, py + 0.02, zs], [pec.x - 0.13, py - d * 0.12, zs + 0.06 * z], [pec.x - 0.02, py - 0.02, zs], palette.fin);
  }

  // Eyes: a raised quad on each side, just behind the snout and above the midline.
  const eye = at(0.1);
  const er = Math.max(0.018, d * 0.07);
  for (const z of [1, -1]) {
    const ez = (eye.w * g * 0.5 + 0.004) * z;
    const ey = eye.cy * d + eye.h * d * 0.14;
    const q: Vec3[] = [
      [eye.x + er, ey, ez],
      [eye.x, ey + er, ez],
      [eye.x - er, ey, ez],
      [eye.x, ey - er, ez],
    ];
    b.tri(q[0] as Vec3, q[1] as Vec3, q[2] as Vec3, palette.eye);
    b.tri(q[0] as Vec3, q[2] as Vec3, q[3] as Vec3, palette.eye);
  }

  // Whiskers for the catfish.
  if (fish.speciesId === 'channel_catfish') {
    for (const z of [1, -1]) {
      for (const [len, drop] of [
        [0.2, 0.06],
        [0.14, 0.12],
      ] as const) {
        b.tri([snout[0] - 0.01, snout[1], 0.012 * z], [snout[0] - len, snout[1] - drop, 0.09 * z], [snout[0] - 0.05, snout[1] - 0.025, 0.02 * z], palette.pattern);
      }
    }
  }

  return { positions: new Float32Array(b.pos), colors: new Float32Array(b.col), triangleCount: b.pos.length / 9 };
}

/**
 * Swims the fish: a side-to-side wave that grows toward the tail, so the head stays steady. The
 * wave travels head → tail (crests move toward -x), as a real fish's body wave does.
 * Writes `out` from the rest pose `rest` (both xyz arrays of the same length). Cheap enough for
 * every frame: about 900 vertices.
 */
export function wiggle(rest: Float32Array, out: Float32Array, timeSec: number, amplitude = 0.05, hz = 1.6): void {
  const phase = timeSec * hz * Math.PI * 2;
  for (let i = 0; i < rest.length; i += 3) {
    const x = rest[i] as number;
    const w = clamp((0.3 - x) / 0.8, 0, 1);
    out[i] = x;
    out[i + 1] = rest[i + 1] as number;
    out[i + 2] = (rest[i + 2] as number) + amplitude * w * w * Math.sin(phase + x * 5);
  }
}
