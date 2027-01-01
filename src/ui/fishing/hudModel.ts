// Pure HUD helpers for the fishing screens (design §3 names and units, §4 tension bar, §8 copy).
// No React here, so Jest pins the words and numbers the player sees.
import type { Rarity } from '../../config/economy';
import { speciesTemplate, type Fish } from '../../game/fish';
import type { FishingState } from '../../game/fishing';
import type { TensionZone } from '../../game/reel';


const words = (id: string) => id.split('_').join(' ');
const capital = (s: string) => (s.length > 0 ? s[0]!.toUpperCase() + s.slice(1) : s);

/** "Ember-spotted Rainbow Trout": `[Morph or Pattern] Species`; a plain fish has no prefix (design §3). */
export function fishDisplayName(fish: Pick<Fish, 'speciesId' | 'genes'>): string {
  const species = speciesTemplate(fish.speciesId)?.name ?? capital(words(fish.speciesId));
  const { morph, pattern } = fish.genes;
  const prefix = morph ? capital(morph) : pattern === 'plain' ? '' : capital(pattern.split('_').join('-'));
  return prefix ? `${prefix} ${species}` : species;
}

/** "6 lb 1 oz" (in-app weights, design §3). Under a pound it's ounces only. */
/** "2.72 kg" (two decimals), for the metric line under the weight. */
export function formatWeightKg(weightLb: number): string {
  const w = Number.isFinite(weightLb) ? Math.max(0, weightLb) : 0;
  return `${(Math.round(w * 0.4536 * 100) / 100).toFixed(2)} kg`;
}

export function formatWeight(weightLb: number): string {
  const w = Number.isFinite(weightLb) ? Math.max(0, weightLb) : 0;
  let lb = Math.floor(w);
  let oz = Math.round((w - lb) * 16);
  if (oz === 16) {
    lb += 1;
    oz = 0;
  }
  if (lb === 0) return `${Math.max(1, oz)} oz`;
  return oz === 0 ? `${lb} lb` : `${lb} lb ${oz} oz`;
}

/** Length tiles: imperial big, metric small. Inches round to 0.1 (design §3). */
export function formatLength(lengthCm: number): { inches: string; cm: string } {
  const cm = Number.isFinite(lengthCm) ? Math.max(0, lengthCm) : 0;
  return { inches: `${(Math.round((cm / 2.54) * 10) / 10).toFixed(1)} in`, cm: `${(Math.round(cm * 10) / 10).toFixed(1)} cm` };
}

export interface RarityChip {
  label: string;
  /** Shape carries the meaning, colour only decorates (design §3). */
  glyph: string;
  pips: number;
  color: string;
}

/**
 * The spec's four tiers drawn with the design's chip language (glyph + pips + colour). The design's
 * five tier names wait on Product & Validation; the ids in saves never change.
 */
export const RARITY_CHIPS: Readonly<Record<Rarity, RarityChip>> = {
  common: { label: 'Common', glyph: '●', pips: 1, color: '#8A99A3' },
  uncommon: { label: 'Uncommon', glyph: '◆', pips: 2, color: '#4BAAA8' },
  rare: { label: 'Rare', glyph: '▲', pips: 3, color: '#7398EA' },
  legendary: { label: 'Legendary', glyph: '♛', pips: 4, color: '#F2B233' },
};

/** "Rare · Ember-spotted" (design §3 chip format). Plain fish show the tier only. */
export function rarityChipText(fish: Pick<Fish, 'rarity' | 'genes'>): string {
  const tier = RARITY_CHIPS[fish.rarity]?.label ?? capital(fish.rarity);
  const { morph, pattern } = fish.genes;
  const detail = morph ? capital(morph) : pattern === 'plain' ? '' : capital(pattern.split('_').join('-'));
  return detail ? `${tier} · ${detail}` : tier;
}

/** Where SNAP! starts: just past halfway from the top of the sweet spot to the end of the bar. */
export const SNAP_FRACTION = 0.55;
export const snapStart = (zoneHi: number) => zoneHi + (1 - zoneHi) * SNAP_FRACTION;

/** The four bands of the bar as fractions 0–1, left to right. */
export function barBands(zoneLo: number, zoneHi: number) {
  const lo = Math.min(1, Math.max(0, zoneLo));
  const hi = Math.min(1, Math.max(lo, zoneHi));
  const snap = snapStart(hi);
  return { slack: [0, lo], sweet: [lo, hi], easy: [hi, snap], snap: [snap, 1] } as const;
}

/** The needle's badge: ✓ in the sweet spot, ! when straining, ~ when slack (design §4). */
export const NEEDLE_BADGE: Readonly<Record<TensionZone, string>> = { good: '✓', tight: '!', slack: '~' };

/** The header line over the bar (design §4). */
export const REEL_HEADER: Readonly<Record<TensionZone, string>> = {
  good: 'Sweet spot. Hold it there!',
  tight: 'Easy… let it run.',
  slack: 'Slack line. Reel in!',
};

/** Fishing copy (design §8). */
export const COPY = {
  castHint: 'Swipe up from the ring to cast',
  waiting: 'Waiting for a bite…',
  bite: 'Bite! Tap to hook',
  missed: "It got away. The lake's patient. Cast again!",
  escaped: "Snap! That one was feisty. Next cast's yours.",
  firstCatch: "Your first catch! Let's hang it on the wall.",
  tutorial: [
    { title: 'Welcome to the dock!', body: 'Swipe up from the ring to cast. A longer swipe goes farther.' },
    { title: "Something's nibbling…", body: 'Tap when the bobber dips!' },
    { title: 'Hold to reel.', body: 'Keep the needle in the sweet spot. Let go to ease off.' },
  ],
  kept: "Kept! It's in your collection.",
  /** The first trophy (design §8 Keep line). The Cabin tab hasn't landed, so don't send players to it (AIN-187). */
  mounted: 'Mounted! Your cabin wall is coming soon.',
  keepAndMount: 'Keep & mount',
  released: (xp: number) => `Back you go. +${xp} XP`,
  sold: (coins: number) => `Sold for ${coins} coins.`,
  collectionFull: 'Your collection is full. Release or sell this one.',
  /** Android Back on the result card: the card stays, this says why. */
  backOnCard: 'Keep, release or sell it to fish on.',
  backOnFirstCard: 'Keep & mount your first trophy to fish on.',
} as const;

/**
 * Whether the result card stacks its Keep / Release / Sell buttons (AIN-187). In a row the three
 * buttons share about 330 dp: "Keep & mount" touches the edge at 1.15x and labels clip at 2x.
 */
export const CHOICES_STACK_FONT_SCALE = 1.1;
export function choicesStacked(fontScale: number): boolean {
  return fontScale >= CHOICES_STACK_FONT_SCALE;
}

/**
 * What Android Back does on the lake (AIN-128). `card`: a landed fish waits on the result card, so
 * Back stays on it and shows a hint (a reflex Back must not leave the choice unresolved). `loop`: a
 * cast, bite or fight is under way, so Back is swallowed (letting the fish go or reeling in would
 * cost the player a catch, or a Today's Lake attempt). `null`: the idle dock is the root screen, so
 * Back does the usual Android thing and moves the app to the background.
 */
export type BackTarget = 'card' | 'loop' | null;

export function backTarget(hasPendingCatch: boolean, phase: FishingState['phase']): BackTarget {
  if (hasPendingCatch) return 'card';
  return phase === 'idle' ? null : 'loop';
}
