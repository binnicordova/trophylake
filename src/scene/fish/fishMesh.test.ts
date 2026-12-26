import { generateFish, SPECIES, type Fish } from '../../game/fish';
import { buildFishMesh, FISH_MAX_TRIANGLES, srgbToLinear, wiggle } from './fishMesh';

const ids = Object.keys(SPECIES);
/** One fish of every species and rarity tier we can reach from a few seeds. */
const sample: Fish[] = ids.flatMap((id) => Array.from({ length: 40 }, (_, i) => generateFish(i * 7919 + 1, id)));

const faceColors = (colors: Float32Array) => {
  const out = new Set<string>();
  for (let i = 0; i < colors.length; i += 9) out.add(`${(colors[i] as number).toFixed(2)},${(colors[i + 1] as number).toFixed(2)},${(colors[i + 2] as number).toFixed(2)}`);
  return out;
};

describe('buildFishMesh', () => {
  it('stays inside the triangle budget for every species, tail and pattern', () => {
    for (const fish of sample) {
      const m = buildFishMesh(fish);
      expect(m.triangleCount).toBeLessThanOrEqual(FISH_MAX_TRIANGLES);
      expect(m.triangleCount).toBeGreaterThan(240);
      expect(m.positions.length).toBe(m.triangleCount * 9);
      expect(m.colors.length).toBe(m.positions.length);
    }
  });

  it('is deterministic: the same fish gives the same mesh', () => {
    const fish = generateFish(1234, 'rainbow_trout');
    const a = buildFishMesh(fish);
    const b = buildFishMesh(JSON.parse(JSON.stringify(fish)) as Fish);
    expect(Array.from(b.positions)).toEqual(Array.from(a.positions));
    expect(Array.from(b.colors)).toEqual(Array.from(a.colors));
  });

  it('is one length long, snout at +x, and the body depth follows the genes', () => {
    const fish = generateFish(5, 'bluegill');
    const m = buildFishMesh(fish);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < m.positions.length; i += 3) {
      minX = Math.min(minX, m.positions[i] as number);
      maxX = Math.max(maxX, m.positions[i] as number);
      minY = Math.min(minY, m.positions[i + 1] as number);
      maxY = Math.max(maxY, m.positions[i + 1] as number);
    }
    expect(maxX).toBeCloseTo(0.52, 2);
    expect(minX).toBeCloseTo(-0.5, 2);
    const thin = buildFishMesh({ ...fish, genes: { ...fish.genes, body: { ...fish.genes.body, depth: 0.2 } } });
    const thinMaxY = Math.max(...Array.from(thin.positions).filter((_, i) => i % 3 === 1));
    expect(thinMaxY).toBeLessThan(maxY);
    expect(Number.isFinite(minY)).toBe(true);
  });

  it('gives each face one flat colour, in linear space, with a little jitter', () => {
    const m = buildFishMesh(generateFish(9, 'yellow_perch'));
    for (let i = 0; i < m.colors.length; i += 9) {
      expect(m.colors[i + 3]).toBe(m.colors[i]);
      expect(m.colors[i + 6]).toBe(m.colors[i]);
    }
    for (const v of m.colors) expect(v >= 0 && v <= 1).toBe(true);
    // Jitter: more distinct face colours than palette entries.
    expect(faceColors(m.colors).size).toBeGreaterThan(20);
    expect(srgbToLinear(1)).toBeCloseTo(1, 6);
    expect(srgbToLinear(0.5)).toBeCloseTo(0.214, 3);
  });

  it('paints the pattern genes: a plain fish has fewer distinct colour groups than a patterned one', () => {
    const base = generateFish(21, 'largemouth_bass');
    const share = (pattern: string) => {
      const m = buildFishMesh({ ...base, genes: { ...base.genes, pattern: pattern as Fish['genes']['pattern'], patternDensity: 1 } });
      const pat = base.genes.colors.pattern;
      const target = [1, 3, 5].map((i) => srgbToLinear(parseInt(pat.slice(i, i + 2), 16) / 255));
      let hits = 0;
      for (let i = 0; i < m.colors.length; i += 9) {
        if (Math.abs((m.colors[i] as number) - (target[0] as number)) < 0.03 && Math.abs((m.colors[i + 1] as number) - (target[1] as number)) < 0.03) hits++;
      }
      return hits / m.triangleCount;
    };
    const plain = share('plain');
    for (const p of ['barred', 'striped', 'spotted', 'speckled', 'tiger', 'leopard']) expect(share(p)).toBeGreaterThan(plain + 0.02);
    // A pattern a newer bundle added renders as plain instead of throwing.
    expect(share('future_pattern')).toBeCloseTo(plain, 5);
  });

  it('adds whiskers to the catfish only, and every tail shape builds', () => {
    const cat = buildFishMesh(generateFish(3, 'channel_catfish'));
    const catAsBass = buildFishMesh({ ...generateFish(3, 'channel_catfish'), speciesId: 'largemouth_bass' });
    expect(cat.triangleCount - catAsBass.triangleCount).toBe(4);
    const fish = generateFish(3, 'bluegill');
    for (const tail of ['forked', 'rounded', 'square', 'fan']) {
      const m = buildFishMesh({ ...fish, genes: { ...fish.genes, body: { ...fish.genes.body, tail: tail as Fish['genes']['body']['tail'] } } });
      expect(m.triangleCount).toBeLessThanOrEqual(FISH_MAX_TRIANGLES);
    }
  });

  it('survives broken body genes', () => {
    const fish = generateFish(3, 'bluegill');
    const m = buildFishMesh({ ...fish, genes: { ...fish.genes, body: { depth: Number.NaN, girth: -1, tail: 'forked' }, colors: { ...fish.genes.colors, base: 'red' } } });
    for (const v of m.positions) expect(Number.isFinite(v)).toBe(true);
    for (const v of m.colors) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('wiggle', () => {
  it('keeps the head still, swings the tail, and never moves x or y', () => {
    const m = buildFishMesh(generateFish(8, 'rainbow_trout'));
    const out = new Float32Array(m.positions.length);
    let headMove = 0;
    let tailMove = 0;
    for (const t of [0.1, 0.3, 0.55]) {
      wiggle(m.positions, out, t, 0.05);
      for (let i = 0; i < out.length; i += 3) {
        expect(out[i]).toBe(m.positions[i]);
        expect(out[i + 1]).toBe(m.positions[i + 1]);
        const dz = Math.abs((out[i + 2] as number) - (m.positions[i + 2] as number));
        expect(dz).toBeLessThanOrEqual(0.05 + 1e-6);
        if ((m.positions[i] as number) > 0.3) headMove = Math.max(headMove, dz);
        if ((m.positions[i] as number) < -0.4) tailMove = Math.max(tailMove, dz);
      }
    }
    expect(headMove).toBe(0);
    expect(tailMove).toBeGreaterThan(0.02);
  });

  it('sends the body wave from head to tail, the way a fish swims', () => {
    // A row of points along the body at mid-depth; find where the sideways offset peaks.
    const xs = Array.from({ length: 81 }, (_, i) => 0.3 - i * 0.01);
    const rest = new Float32Array(xs.flatMap((x) => [x, 0, 0]));
    const out = new Float32Array(rest.length);
    const crestAt = (t: number) => {
      wiggle(rest, out, t, 0.05);
      // Normalise by the head-to-tail growth so we track the wave's phase, not its envelope.
      let best = -Infinity;
      let bestX = 0;
      xs.forEach((x, i) => {
        const w = Math.min(1, Math.max(0, (0.3 - x) / 0.8));
        if (w < 0.2) return;
        const v = (out[i * 3 + 2] as number) / (w * w);
        if (v > best) {
          best = v;
          bestX = x;
        }
      });
      return bestX;
    };
    const a = crestAt(0.05);
    const b = crestAt(0.1);
    expect(b).toBeLessThan(a);
  });
});

describe('pattern scale', () => {
  it('clamps a zero or negative patternScale instead of painting everything or nothing', () => {
    const base = generateFish(21, 'largemouth_bass');
    const withScale = (patternScale: number) =>
      buildFishMesh({ ...base, genes: { ...base.genes, pattern: 'barred', patternDensity: 1, patternScale } });
    const distinct = (m: ReturnType<typeof buildFishMesh>) => faceColors(m.colors).size;
    expect(distinct(withScale(0))).toBe(distinct(withScale(0.5)));
    expect(distinct(withScale(-3))).toBe(distinct(withScale(0.5)));
    expect(distinct(withScale(Number.NaN))).toBe(distinct(withScale(1)));
  });
});
