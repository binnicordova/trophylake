// What the trophy card shows (spec §5.1–5.2, design §5 "Share cards"), as pure data so it's tested
// without rendering. The percentile ranks against today's lake's own seeded fish, never players.
import type { DateKey } from '../../data/types';
import { percentileInLake, type Fish } from '../../game/fish';
import { levelIdFor, todaysLakeNumber } from '../../game/rng';
import { fishDisplayName, formatLength, rarityChipText } from '../fishing/hudModel';
import { dateLabel, lakeTitle } from '../today/todayModel';

export type CardFormat = '4x5' | '9x16';

/** Output pixels (spec §5: 1080×1350 for posts, 1080×1920 for Stories). */
export const CARD_PX: Readonly<Record<CardFormat, { width: number; height: number }>> = {
  '4x5': { width: 1080, height: 1350 },
  '9x16': { width: 1080, height: 1920 },
};

/** Stories keep 250 px of 1920 clear at the top and bottom (design §5). */
export const STORY_SAFE_FRACTION = 250 / 1920;

export const STORE_URL = 'https://play.google.com/store/apps/details?id=com.binnicordova.trophylake';
/** The free GitHub Pages short link (spec §5 "Links"). */
export const SHORT_LINK = 'https://binnicordova.github.io/trophylake/go/share';

/** The store link with the UTM referrer (spec §5): `…&referrer=utm_source%3Dshare%26utm_medium%3D<surface>`. */
export const storeLink = (surface: string) => `${STORE_URL}&referrer=${encodeURIComponent(`utm_source=share&utm_medium=${surface}`)}`;

export const CARD_COPY = {
  prompt: "That's a trophy. Show it off?",
  make: 'Make a trophy card',
  qrCaption: "Fish today's lake",
  playFree: 'Play free on Google Play',
  percentile: (p: number) => `Bigger than ${p}% of fish in today's lake`,
} as const;

export interface CardView {
  name: string;
  /** "56.1 cm · 6.0 lb" (design §5; cards show tenths of a lb). */
  measure: string;
  /** "Rare · Ember-spotted". */
  rarity: string;
  season: string;
  lakeChip: string;
  /** Null for the smallest fish of the lake (rank 0): the slot stays reserved but empty. */
  percentile: string | null;
  /** "Cedar Hollow · Sun, Dec 27", or just the date before the cabin is named. */
  footerLeft: string;
  /** The short link without the scheme, for the footer. */
  shortLinkText: string;
  /** What the QR code encodes: the store link with the trophy-card referrer. */
  qrValue: string;
}

export interface CardContext {
  dateKey: DateKey;
  season: { id: string; name: string };
  cabinName?: string | null;
}

/** "Season 1 · Golden Hour Lake" from a season id like `s1`. */
export function seasonLabel(season: { id: string; name: string }): string {
  const n = /^s(\d+)$/.exec(season.id)?.[1];
  return n ? `Season ${n} · ${season.name}` : season.name;
}

export function cardView(fish: Fish, ctx: CardContext): CardView {
  const p = percentileInLake(fish.weightLb, levelIdFor(ctx.dateKey));
  const date = dateLabel(ctx.dateKey);
  const cabin = ctx.cabinName?.trim();
  return {
    name: fishDisplayName(fish),
    measure: `${formatLength(fish.lengthCm).cm} · ${(Math.round(Math.max(0, fish.weightLb) * 10) / 10).toFixed(1)} lb`,
    rarity: rarityChipText(fish),
    season: seasonLabel(ctx.season),
    lakeChip: lakeTitle({ number: todaysLakeNumber(ctx.dateKey) }),
    percentile: p >= 1 ? CARD_COPY.percentile(p) : null,
    footerLeft: cabin ? `${cabin} · ${date}` : date,
    shortLinkText: SHORT_LINK.replace(/^https:\/\//, ''),
    qrValue: storeLink('trophy_card'),
  };
}

/** Offer the card unprompted after a rare (or better) fish or the daily trophy (spec §5.1). */
export const promptsCard = (fish: Pick<Fish, 'rarity'>, isTodaysTrophy: boolean) => isTodaysTrophy || fish.rarity === 'rare' || fish.rarity === 'legendary';
