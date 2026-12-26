// Small numeric helpers shared by the pure game code and the scene's pure geometry.
// Arithmetic only (no Math.sin and friends), so results match on every JS engine.

/** `v` limited to [lo, hi]. */
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Linear blend from `a` (t = 0) to `b` (t = 1). */
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** `v` if it's a finite number, otherwise `fallback` (NaN and ±Infinity from bad input or config). */
export const finiteOr = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);
