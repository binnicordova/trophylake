import { resolveEconomy } from '../../config/economy';
import type { DailyAttempt } from '../../data/DailyStatsRepo';
import { percentileInLake } from '../../game/fish';
import { todaysLake } from '../../game/todaysLake';
import { initialSave } from '../../state/gameStore';
import { attemptsLeft, attemptTiles, dateLabel, lakeFor, lakeTitle, nextDailyCast, tenthsLb, TODAY_COPY, todayView } from './todayModel';

const DAY = '20270118';
const lake = todaysLake(DAY);
const e = resolveEconomy();
// 2027-01-18 17:18 UTC: 6h 42m to the reset.
const NOW = Date.UTC(2027, 0, 18, 17, 18);

const miss: DailyAttempt = { result: 'miss', weightTenthsLb: 0 };
const caught = (tenths: number): DailyAttempt => ({ result: 'catch', weightTenthsLb: tenths });
const trophy = (tenths: number): DailyAttempt => ({ result: 'trophy', weightTenthsLb: tenths });

describe('todayModel', () => {
  it('formats the date in UTC, whatever the device time zone', () => {
    expect(dateLabel('20270118')).toBe('Mon, Jan 18');
    expect(dateLabel('20271231')).toBe('Fri, Dec 31');
  });

  it('numbers the lake from the launch day and leaves the number off before it', () => {
    expect(lakeTitle({ number: 18 })).toBe("Today's Lake #18");
    expect(lakeTitle({ number: 0 })).toBe("Today's Lake");
    expect(lakeTitle({ number: -4 })).toBe("Today's Lake");
  });

  it('formats card weights in tenths of a lb', () => {
    expect(tenthsLb(42)).toBe('4.2 lb');
    expect(tenthsLb(60)).toBe('6.0 lb');
    expect(tenthsLb(-3)).toBe('0.0 lb');
  });

  it('tells the tiles apart by emoji and word, with the next attempt marked', () => {
    const tiles = attemptTiles([miss, caught(31), trophy(42)], 5);
    expect(tiles.map((t) => t.kind)).toEqual(['miss', 'catch', 'trophy', 'next', 'open']);
    expect(tiles.map((t) => t.emoji)).toEqual(['🌊', '🐟', '🏆', '🎣', '']);
    expect(tiles.map((t) => t.label)).toEqual(['Miss', 'Catch', 'Trophy', 'Up next', 'Open']);
    expect(tiles.map((t) => t.detail)).toEqual([null, '3.1 lb', '4.2 lb', null, null]);
    expect(tiles.map((t) => t.n)).toEqual([1, 2, 3, 4, 5]);
  });

  it('starts the day with 5 open attempts and a CTA for the first', () => {
    const v = todayView(lake, [], NOW, e);
    expect(v.total).toBe(e.todaysLakeAttempts);
    expect(v.attemptsLeft).toBe(5);
    expect(v.cta).toBe('Fish attempt 1 of 5');
    expect(v.best).toBeNull();
    expect(v.doneLine).toBeNull();
    expect(v.resetLine).toBe('New lake in 6h 42m');
    expect(v.tiles[0]?.kind).toBe('next');
  });

  it('is spoiler-free: the trophy card names the species only', () => {
    const v = todayView(lake, [], NOW, e);
    expect(v.trophySpecies.length).toBeGreaterThan(0);
    const text = JSON.stringify(v);
    expect(text).not.toMatch(/\b(spot|hot spot|lane|near|mid|far|left|right)\b/i);
    expect(v.trophyLanded).toBe(false);
    expect(todayView(lake, [trophy(42)], NOW, e).trophyLanded).toBe(true);
  });

  it("ranks the best weight against today's lake, never against players", () => {
    const v = todayView(lake, [miss, caught(31), caught(55)], NOW, e);
    expect(v.best?.text).toBe('Best today: 5.5 lb');
    const p = percentileInLake(5.5, lake.levelId);
    expect(v.best?.percentile).toBe(p >= 1 ? `Bigger than ${p}% of fish in today's lake` : null);
    expect(JSON.stringify(v)).not.toMatch(/players/);
    expect(v.cta).toBe('Fish attempt 4 of 5');
  });

  it('ends the day after attempt 5 with the reset countdown', () => {
    const v = todayView(lake, [miss, miss, caught(20), miss, miss], NOW, e);
    expect(v.attemptsLeft).toBe(0);
    expect(v.cta).toBeNull();
    expect(v.doneLine).toBe(TODAY_COPY.done('6h 42m'));
    expect(v.doneLine).toBe("That's today's lake! New one in 6h 42m.");
  });

  it('gives the same view to every player on the same day', () => {
    const a = todayView(todaysLake(DAY), [caught(31)], NOW, e);
    const b = todayView(todaysLake(DAY), [caught(31)], NOW, e);
    expect(a).toEqual(b);
  });

  it('caches the lake per day', () => {
    expect(lakeFor(DAY)).toBe(lakeFor(DAY));
    expect(lakeFor('20270119').dateKey).toBe('20270119');
    expect(lakeFor(DAY).dateKey).toBe(DAY);
  });

  describe('nextDailyCast', () => {
    const save = (attempts: DailyAttempt[], open = false, dateKey = DAY) => ({ todaysLake: { ...initialSave().todaysLake, dateKey, attempts, open } });

    it('fixes the attempt number at cast time', () => {
      expect(nextDailyCast(save([]), DAY, e)).toEqual({ lake: lakeFor(DAY), attempt: 0 });
      expect(nextDailyCast(save([miss, caught(10)]), DAY, e)?.attempt).toBe(2);
    });

    it('refuses a cast when the attempts are used or one is still open', () => {
      expect(nextDailyCast(save([miss, miss, miss, miss, miss]), DAY, e)).toBeNull();
      expect(nextDailyCast(save([miss], true), DAY, e)).toBeNull();
      expect(attemptsLeft(save([miss, miss]), DAY, e)).toBe(3);
    });

    it("starts fresh on a new UTC day: yesterday's attempts don't count", () => {
      const yesterday = save([miss, miss, miss, miss, miss], false, '20270117');
      expect(nextDailyCast(yesterday, DAY, e)?.attempt).toBe(0);
      expect(attemptsLeft(yesterday, DAY, e)).toBe(5);
    });
  });
});
