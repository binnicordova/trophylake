// The spoiler-free daily text line (spec §5.3, design §5):
//
//   Trophy Lake · Today's Lake #18
//   🌊🐟🏆🌊🐟  trophy on cast 3 · 4.2 lb (top 3%)
//   https://binnicordova.github.io/trophylake/go/share
//
// One emoji per attempt used: 🌊 a miss, 🐟 a catch, 🏆 the trophy. It never names the lure or the
// spot, and the rank is against today's lake's own fish, never against players.
import type { DailyAttempt } from '../../data/DailyStatsRepo';
import { percentileInLake } from '../../game/fish';
import { bestScore, type TodaysLake } from '../../game/todaysLake';
import { lakeTitle, tenthsLb } from './todayModel';

/** The free GitHub Pages short link (spec §5 "Links"). */
export const SHORT_LINK = 'https://binnicordova.github.io/trophylake/go/share';

const EMOJI: Readonly<Record<DailyAttempt['result'], string>> = { miss: '🌊', catch: '🐟', trophy: '🏆' };

/** "top 3%": the share of today's lake's fish at least this heavy (1–100). */
export function topPercent(weightTenths: number, lake: Pick<TodaysLake, 'levelId'>): number {
  const p = percentileInLake(weightTenths / 10, lake.levelId); // 0–99: bigger than p% of the lake's fish
  return Math.min(100, Math.max(1, 100 - p));
}

/** The line, or null before the first attempt of the day ends. */
export function dailyLine(lake: Pick<TodaysLake, 'number' | 'levelId'>, attempts: readonly DailyAttempt[]): string | null {
  if (attempts.length === 0) return null;
  const emoji = attempts.map((a) => EMOJI[a.result]).join('');
  const trophyAt = attempts.findIndex((a) => a.result === 'trophy');
  let summary: string;
  if (trophyAt >= 0) {
    const w = attempts[trophyAt]?.weightTenthsLb ?? 0;
    summary = `trophy on cast ${trophyAt + 1} · ${tenthsLb(w)} (top ${topPercent(w, lake)}%)`;
  } else {
    const best = bestScore(attempts);
    summary = best > 0 ? `best ${tenthsLb(best)} (top ${topPercent(best, lake)}%)` : 'the fish won today 🌊';
  }
  return `Trophy Lake · ${lakeTitle(lake)}\n${emoji}  ${summary}\n${SHORT_LINK}`;
}
