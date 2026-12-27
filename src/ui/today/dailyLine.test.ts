import { BufferedAnalyticsRepo } from '../../data/adapters/shared/BufferedAnalyticsRepo';
import { BufferedCrashRepo } from '../../data/adapters/shared/BufferedCrashRepo';
import { StubShareRepo } from '../../data/adapters/stub/stubs';
import type { DailyAttempt } from '../../data/DailyStatsRepo';
import { percentileInLake } from '../../game/fish';
import { todaysLake } from '../../game/todaysLake';
import { dailyLine, shareDailyLine, SHORT_LINK, topPercent } from './dailyLine';

const lake = todaysLake('20270118');
const miss: DailyAttempt = { result: 'miss', weightTenthsLb: 0 };
const caught = (t: number): DailyAttempt => ({ result: 'catch', weightTenthsLb: t });
const trophy = (t: number): DailyAttempt => ({ result: 'trophy', weightTenthsLb: t });

describe('dailyLine', () => {
  it('is empty before the first attempt ends', () => {
    expect(dailyLine(lake, [])).toBeNull();
  });

  it('matches the design layout with the trophy', () => {
    const top = topPercent(42, lake);
    expect(dailyLine(lake, [miss, caught(31), trophy(42), miss, caught(20)])).toBe(
      `Trophy Lake · Today's Lake #18\n🌊🐟🏆🌊🐟  trophy on cast 3 · 4.2 lb (top ${top}%)\n${SHORT_LINK}`,
    );
  });

  it('shows the best weight without a trophy, and a kind line with no catch', () => {
    const top = topPercent(31, lake);
    expect(dailyLine(lake, [miss, caught(31), caught(12)])?.split('\n')[1]).toBe(`🌊🐟🐟  best 3.1 lb (top ${top}%)`);
    expect(dailyLine(lake, [miss, miss])?.split('\n')[1]).toBe('🌊🌊  the fish won today 🌊');
  });

  it('has one emoji per attempt used', () => {
    const line = dailyLine(lake, [miss, caught(10)]) ?? '';
    expect(line.split('\n')[1]?.startsWith('🌊🐟  ')).toBe(true);
  });

  it('stays spoiler-free and never ranks against players', () => {
    const line = dailyLine(lake, [miss, trophy(42), caught(31)]) ?? '';
    expect(line).not.toMatch(/\b(spot|lane|near|mid|far|left|right|lure|players?)\b/i);
  });

  it('ranks against the lake: top% is 100 minus the percentile, kept within 1–100', () => {
    expect(topPercent(42, lake)).toBe(Math.max(1, 100 - percentileInLake(4.2, lake.levelId)));
    expect(topPercent(100_000, lake)).toBe(1);
    expect(topPercent(1, lake)).toBeLessThanOrEqual(100);
  });

  it('leaves the lake number off before the launch day', () => {
    expect(dailyLine(todaysLake('20261227'), [miss])?.split('\n')[0]).toBe("Trophy Lake · Today's Lake");
  });
});

describe('dailyLine attempts cap', () => {
  it('counts only the day\'s total attempts', () => {
    const line = dailyLine(lake, [miss, miss, miss, miss, miss, caught(30)], 5) ?? '';
    expect(line.split('\n')[1]).toBe('🌊🌊🌊🌊🌊  the fish won today 🌊');
  });
});

describe('shareDailyLine (spec §7 share contract)', () => {
  const LINE = 'Trophy Lake · Today\'s Lake #18';
  const setup = () => ({ analytics: new BufferedAnalyticsRepo(), share: new StubShareRepo(), crash: new BufferedCrashRepo() });
  const names = (r: ReturnType<typeof setup>) => r.analytics.recent().map((e) => e.name).reverse();

  it.each(['sheet', 'copy'] as const)('logs share_started and share_completed for %s', async (method) => {
    const r = setup();
    await expect(shareDailyLine(r, LINE, method, 3)).resolves.toBe(true);
    expect(names(r)).toEqual(['share_started', 'share_completed']);
    for (const e of r.analytics.recent()) expect(e.params).toEqual({ surface: 'daily_lake_line', method, attempts: 3 });
    expect(r.share.shared).toEqual([{ kind: method === 'copy' ? 'copy' : 'text', payload: LINE, surface: 'daily_lake_line' }]);
  });

  it('skips share_completed when the sheet is dismissed or the copy fails', async () => {
    const r = setup();
    jest.spyOn(r.share, 'shareText').mockResolvedValue({ completed: false });
    jest.spyOn(r.share, 'copyText').mockResolvedValue(false);
    await expect(shareDailyLine(r, LINE, 'sheet', 1)).resolves.toBe(false);
    await expect(shareDailyLine(r, LINE, 'copy', 1)).resolves.toBe(false);
    expect(names(r)).toEqual(['share_started', 'share_started']);
  });

  it('records a throw to CrashRepo and does not log share_completed', async () => {
    const r = setup();
    jest.spyOn(r.share, 'copyText').mockRejectedValue(new Error('no clipboard'));
    await expect(shareDailyLine(r, LINE, 'copy', 2)).resolves.toBe(false);
    expect(names(r)).toEqual(['share_started']);
    expect(r.crash.recent()[0]?.params).toMatchObject({ message: 'Error: no clipboard', during: 'daily_line_copy' });
  });
});
