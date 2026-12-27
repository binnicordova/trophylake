// What the Today's Lake screen shows (design §4 screen 07, §8 copy), as pure data so it's tested
// without rendering. The trophy card is spoiler-free: it names the species only, never the spot.
import { resolveEconomy, type Economy } from '../../config/economy';
import type { DailyAttempt } from '../../data/DailyStatsRepo';
import type { DateKey } from '../../data/types';
import { percentileInLake, speciesTemplate } from '../../game/fish';
import type { DailyCast } from '../../game/fishing';
import { bestScore, resetCountdown, todaysLake, type TodaysLake, type Weather } from '../../game/todaysLake';
import { attemptsOn, type SaveData } from '../../state/gameStore';

export const TODAY_COPY = {
  sameLake: 'Same lake for everyone today',
  rules: (casts: number) => `${casts} casts at it. Your best weight counts. Gear is evened out.`,
  trophyTitle: "Today's trophy",
  trophyHint: 'Same fish for everyone. Where it bites is up to you.',
  trophyLanded: 'You landed it!',
  cta: (n: number, total: number) => `Fish attempt ${n} of ${total}`,
  done: (countdown: string) => `That's today's lake! New one in ${countdown}.`,
  resetIn: (countdown: string) => `New lake in ${countdown}`,
  best: (lb: string) => `Best today: ${lb}`,
  percentile: (p: number) => `Bigger than ${p}% of fish in today's lake`,
  offline: 'No signal? No problem. The lake works offline.',
  /** The chip over the lake while casts count as attempts. */
  lakeChip: (title: string, n: number, total: number) => `${title} · cast ${n} of ${total}`,
  freeFishing: 'Free fishing',
  /** The daily line's buttons (design §5). */
  lineShare: 'Share',
  lineCopy: 'Copy',
  lineCopied: 'Copied ✓',
} as const;

const WEATHER_LABEL: Readonly<Record<Weather, string>> = {
  clear: '☀️ Clear',
  golden: '🌅 Golden hour',
  overcast: '☁️ Overcast',
  drizzle: '🌦️ Drizzle',
  fog: '🌫️ Fog',
};

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Sat, Jan 18" for a UTC `YYYYMMDD` (no Intl, so it reads the same on every device and time zone). */
export function dateLabel(dateKey: DateKey): string {
  const d = new Date(Date.UTC(Number(dateKey.slice(0, 4)), Number(dateKey.slice(4, 6)) - 1, Number(dateKey.slice(6, 8))));
  if (Number.isNaN(d.getTime())) return dateKey;
  return `${DAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** "Today's Lake #18". Before the launch day the number would be 0 or less, so it's left off. */
export const lakeTitle = (lake: Pick<TodaysLake, 'number'>) => (lake.number >= 1 ? `Today's Lake #${lake.number}` : "Today's Lake");

/** "4.2 lb": card and daily-line weights (design §3), from tenths of a lb. */
export const tenthsLb = (tenths: number) => `${(Math.max(0, Math.round(tenths)) / 10).toFixed(1)} lb`;

export type TileKind = 'miss' | 'catch' | 'trophy' | 'next' | 'open';

/** One of the 5 attempt tiles. Emoji + word + border style tell them apart, never colour alone. */
export interface AttemptTile {
  /** 1-based. */
  n: number;
  kind: TileKind;
  emoji: string;
  label: string;
  /** The weight on a catch or the trophy. */
  detail: string | null;
}

const TILE: Readonly<Record<TileKind, { emoji: string; label: string }>> = {
  miss: { emoji: '🌊', label: 'Miss' },
  catch: { emoji: '🐟', label: 'Catch' },
  trophy: { emoji: '🏆', label: 'Trophy' },
  next: { emoji: '🎣', label: 'Up next' },
  open: { emoji: '', label: 'Open' },
};

export function attemptTiles(attempts: readonly DailyAttempt[], total: number): AttemptTile[] {
  return Array.from({ length: Math.max(0, total) }, (_, i) => {
    const a = attempts[i];
    const kind: TileKind = a ? a.result : i === attempts.length ? 'next' : 'open';
    return { n: i + 1, kind, ...TILE[kind], detail: a && a.result !== 'miss' ? tenthsLb(a.weightTenthsLb) : null };
  });
}

export interface TodayView {
  title: string;
  date: string;
  weather: string;
  /** The trophy's species: the only thing the card gives away. */
  trophySpecies: string;
  trophyLanded: boolean;
  tiles: AttemptTile[];
  total: number;
  attemptsLeft: number;
  /** The CTA ("Fish attempt 3 of 5"), or null once the day's attempts are used. */
  cta: string | null;
  /** The best weight so far and its rank in today's lake, or null before the first catch. */
  best: { text: string; percentile: string | null } | null;
  /** "That's today's lake! New one in 6h 42m." after the last attempt. */
  doneLine: string | null;
  resetLine: string;
}

export function todayView(lake: TodaysLake, attempts: readonly DailyAttempt[], nowMs: number, e: Economy = resolveEconomy()): TodayView {
  const total = e.todaysLakeAttempts;
  const used = Math.min(attempts.length, total);
  const left = total - used;
  const score = bestScore(attempts);
  const countdown = resetCountdown(nowMs);
  // Ranked against the lake's own seeded fish, so the line says "of fish in today's lake", never "of players" (spec §5.2).
  const p = score > 0 ? percentileInLake(score / 10, lake.levelId) : 0;
  return {
    title: lakeTitle(lake),
    date: dateLabel(lake.dateKey),
    weather: WEATHER_LABEL[lake.weather],
    trophySpecies: speciesTemplate(lake.trophySpeciesId)?.name ?? 'A mystery fish',
    trophyLanded: attempts.some((a) => a.result === 'trophy'),
    tiles: attemptTiles(attempts.slice(0, total), total),
    total,
    attemptsLeft: left,
    cta: left > 0 ? TODAY_COPY.cta(used + 1, total) : null,
    best: score > 0 ? { text: TODAY_COPY.best(tenthsLb(score)), percentile: p >= 1 ? TODAY_COPY.percentile(p) : null } : null,
    doneLine: left > 0 ? null : TODAY_COPY.done(countdown),
    resetLine: TODAY_COPY.resetIn(countdown),
  };
}

let cached: TodaysLake | null = null;
/** The day's lake, cached for the current day (it's the same for every call on that day). */
export function lakeFor(dateKey: DateKey): TodaysLake {
  if (cached?.dateKey !== dateKey) cached = todaysLake(dateKey);
  return cached;
}

/**
 * The next Today's Lake cast on `day`, or null when the day's attempts are used up or one is still
 * open. The attempt number is fixed here, at cast time, for the whole cast.
 */
export function nextDailyCast(s: Pick<SaveData, 'todaysLake'>, day: DateKey, e: Economy = resolveEconomy()): DailyCast | null {
  const { attempts, open } = attemptsOn(s, day);
  if (open || attempts.length >= e.todaysLakeAttempts) return null;
  return { lake: lakeFor(day), attempt: attempts.length };
}

/** Attempts left on `day`. */
export function attemptsLeft(s: Pick<SaveData, 'todaysLake'>, day: DateKey, e: Economy = resolveEconomy()): number {
  return Math.max(0, e.todaysLakeAttempts - attemptsOn(s, day).attempts.length);
}
