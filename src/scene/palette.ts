import type { SeasonPalette } from '../data/SeasonRepo';

/**
 * What each of a water's 8 palette slots paints (spec §10). A season's `palette.colors` must list
 * its colours in this order, so a new water is a pure palette swap.
 */
export const PALETTE_ROLES = ['waterDeep', 'waterShallow', 'sand', 'grass', 'leaf', 'wood', 'accent', 'sky'] as const;

export type PaletteRole = (typeof PALETTE_ROLES)[number];
export type ScenePalette = Record<PaletteRole, string>;

export function toScenePalette(palette: SeasonPalette): ScenePalette {
  const out = {} as ScenePalette;
  PALETTE_ROLES.forEach((role, i) => {
    out[role] = palette.colors[i] as string;
  });
  return out;
}
