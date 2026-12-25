import { BufferedAnalyticsRepo, DAILY_EVENT_BUDGET } from './adapters/shared/BufferedAnalyticsRepo';
import { BufferedCrashRepo } from './adapters/shared/BufferedCrashRepo';
import { LocalConfigRepo } from './adapters/shared/LocalConfigRepo';
import { LocalSeasonRepo, parseSeasonConfig } from './adapters/shared/LocalSeasonRepo';
import { LocalAuthRepo } from './adapters/shared/KeyValueRepos';
import { MemoryPlayerRepo } from './adapters/stub/stubs';
import { createStubRepos } from './repos';
import { REMOTE_DEFAULTS } from '../config/remoteDefaults';
import { SEASON_1 } from '../config/season1';

describe('ConfigRepo (bundled defaults)', () => {
  it('serves every spec §8 key from the bundled defaults', () => {
    const config = new LocalConfigRepo();
    expect(config.getAll()).toEqual(REMOTE_DEFAULTS);
    expect(config.get('canvas_remount_on_resume')).toBe(false);
  });

  it('applies overrides of the right type and ignores the rest', () => {
    const config = new LocalConfigRepo({ canvas_remount_on_resume: true, starter_price_usd: 'free', nope: 1 } as never);
    expect(config.get('canvas_remount_on_resume')).toBe(true);
    expect(config.get('starter_price_usd')).toBe(4.99);
    expect(config.getAll()).not.toHaveProperty('nope');
  });
});

describe('SeasonRepo', () => {
  const s2 = { ...SEASON_1, id: 's2', name: 'Bayou', water: 'bayou' };

  it('falls back to the bundled Season 1', async () => {
    expect(await new LocalSeasonRepo(new LocalConfigRepo()).current()).toEqual(SEASON_1);
  });

  it('loads a valid season_config_json (seasons ship as data)', async () => {
    const config = new LocalConfigRepo({ season_config_json: JSON.stringify(s2) });
    expect((await new LocalSeasonRepo(config).current()).id).toBe('s2');
  });

  it('rejects malformed, oversized or wrong-palette payloads', () => {
    expect(parseSeasonConfig('{oops')).toBeNull();
    expect(parseSeasonConfig(JSON.stringify({ ...s2, palette: { colors: ['#fff'] } }))).toBeNull();
    expect(parseSeasonConfig(JSON.stringify({ ...s2, speciesIds: [] }))).toBeNull();
    expect(parseSeasonConfig(JSON.stringify({ ...s2, pad: 'x'.repeat(51 * 1024) }))).toBeNull();
  });

  it('caps the payload in UTF-8 bytes, not characters', () => {
    // 'é' is one UTF-16 unit and two UTF-8 bytes: 26K characters, 52 KB.
    expect(parseSeasonConfig(JSON.stringify({ ...s2, pad: 'é'.repeat(26 * 1024) }))).toBeNull();
    expect(parseSeasonConfig(JSON.stringify({ ...s2, pad: 'é'.repeat(1024) }))?.id).toBe('s2');
  });
});

describe('AnalyticsRepo / CrashRepo buffers', () => {
  it('keeps the newest events first and counts the daily budget', () => {
    let t = Date.UTC(2027, 0, 18, 12);
    const analytics = new BufferedAnalyticsRepo({ now: () => t });
    analytics.logEvent('tutorial_begin');
    analytics.logEvent('level_start', { level_id: 'lake_20270118' });
    expect(analytics.recent().map((e) => e.name)).toEqual(['level_start', 'tutorial_begin']);
    expect(analytics.countToday()).toBe(2);
    t += 24 * 3600 * 1000;
    analytics.logEvent('return_visit', { day_bucket: 'd1' });
    expect(analytics.countToday()).toBe(1);
    expect(DAILY_EVENT_BUDGET).toBe(40);
  });

  it('caps the buffer size', () => {
    const analytics = new BufferedAnalyticsRepo();
    for (let i = 0; i < 250; i += 1) analytics.logEvent('tutorial_step', { i });
    expect(analytics.recent()).toHaveLength(200);
    expect(analytics.recent()[0]?.params?.i).toBe(249);
  });

  it('records errors with breadcrumbs', () => {
    const crash = new BufferedCrashRepo();
    crash.log('opened lake');
    crash.recordError(new Error('boom'), { screen: 'home' });
    expect(crash.recent()[0]?.params).toMatchObject({ message: 'Error: boom', screen: 'home', breadcrumbs: 'opened lake' });
  });
});

describe('AuthRepo / DailyStatsRepo / CommerceRepo', () => {
  it('keeps one anonymous uid per install', async () => {
    const storage = new MemoryPlayerRepo();
    const a = await new LocalAuthRepo(storage, () => 'anon_1').ensureUser();
    const b = await new LocalAuthRepo(storage, () => 'anon_2').ensureUser();
    expect(a).toEqual({ uid: 'anon_1', isAnonymous: true });
    expect(b.uid).toBe('anon_1');
  });

  it('creates one uid when first-launch calls overlap', async () => {
    const storage = new MemoryPlayerRepo();
    const makeId = jest.fn().mockReturnValueOnce('anon_1').mockReturnValueOnce('anon_2');
    const auth = new LocalAuthRepo(storage, makeId);
    const [a, b] = await Promise.all([auth.ensureUser(), auth.ensureUser()]);
    expect(a.uid).toBe('anon_1');
    expect(b.uid).toBe('anon_1');
    expect(makeId).toHaveBeenCalledTimes(1);
  });

  it('retries after a failed uid read', async () => {
    const storage = new MemoryPlayerRepo();
    const load = jest.spyOn(storage, 'load').mockRejectedValueOnce(new Error('read failed'));
    const auth = new LocalAuthRepo(storage, () => 'anon_1');
    await expect(auth.ensureUser()).rejects.toThrow('read failed');
    expect((await auth.ensureUser()).uid).toBe('anon_1');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('records Today\'s Lake attempts per UTC day', async () => {
    const { dailyStats } = createStubRepos();
    await dailyStats.recordAttempt('20270118', { result: 'miss', weightTenthsLb: 0 });
    await dailyStats.recordAttempt('20270118', { result: 'trophy', weightTenthsLb: 42 });
    expect((await dailyStats.get('20270118')).attempts.map((a) => a.result)).toEqual(['miss', 'trophy']);
    expect((await dailyStats.get('20270119')).attempts).toEqual([]);
  });

  it('the starter is a fake door: nothing is purchased or granted', async () => {
    const { commerce } = createStubRepos();
    expect(commerce.purchasesOpen).toBe(false);
    expect(await commerce.purchase('starter_v1')).toEqual({ status: 'fake_door' });
    expect((await commerce.listProducts())[0]).toMatchObject({ sku: 'starter_v1', priceLabel: '$4.99' });
  });

  it('stub repos never open a share sheet', async () => {
    const { share, mode } = createStubRepos();
    expect(mode).toBe('stub');
    expect(await share.shareText('Trophy Lake · Today\'s Lake #18', 'daily_lake_line')).toEqual({ completed: true });
  });
});
