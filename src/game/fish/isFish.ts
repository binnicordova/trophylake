import type { Fish } from './generateFish';
import { RARITIES, speciesTemplate } from './species';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isNonNegative = (v: unknown): v is number => isFiniteNumber(v) && v >= 0;
const HEX = /^#[0-9a-f]{6}$/i;
const isHex = (v: unknown) => typeof v === 'string' && HEX.test(v);

/**
 * Whether a value loaded from a save is a whole `Fish` that the collection and trophy-wall UI can
 * read without throwing.
 *
 * Species and pattern ids only need to be non-empty strings, not ids this bundle knows. An OTA
 * rollback can run an older bundle against a save made by a newer one, and dropping those fish
 * would lose them for good on the next write. The UI renders an unknown species with
 * `speciesTemplate(id) ?? genericSpecies` instead. Use `isKnownFish` where a template is required.
 */
export function isFish(v: unknown): v is Fish {
  if (!isObject(v)) return false;
  const { genes } = v;
  if (!isObject(genes) || !isObject(genes.colors) || !isObject(genes.body)) return false;
  const { colors, body } = genes;
  return (
    isFiniteNumber(v.v) &&
    isFiniteNumber(v.seed) &&
    typeof v.speciesId === 'string' &&
    v.speciesId.length > 0 &&
    (RARITIES as readonly unknown[]).includes(v.rarity) &&
    isNonNegative(v.lengthCm) &&
    isNonNegative(v.weightLb) &&
    isFiniteNumber(v.sizeQuantile) &&
    v.sizeQuantile >= 0 &&
    v.sizeQuantile <= 1 &&
    typeof genes.pattern === 'string' &&
    genes.pattern.length > 0 &&
    (genes.morph === null || typeof genes.morph === 'string') &&
    isHex(colors.base) &&
    isHex(colors.belly) &&
    isHex(colors.pattern) &&
    isHex(colors.fin) &&
    isFiniteNumber(genes.patternScale) &&
    isFiniteNumber(genes.patternDensity) &&
    isFiniteNumber(body.depth) &&
    isFiniteNumber(body.girth) &&
    typeof body.tail === 'string'
  );
}

/** `isFish`, and this bundle has a template for its species. */
export const isKnownFish = (v: unknown): v is Fish => isFish(v) && speciesTemplate(v.speciesId) !== undefined;
