import type { AnalyticsParams } from '../../data/types';
import { MemoryPlayerRepo } from '../../data/adapters/stub/stubs';
import { generateFish } from '../../game/fish';
import type { FishingCue } from '../../game/fishing';
import { TROPHY_KEPT_PER_SESSION } from '../../game/session';
import { dailyCastRoll, todaysLake } from '../../game/todaysLake';
import { createGameStore } from '../../state/gameStore';
import { PERF_MIN_FRAMES, SessionTracker } from './SessionTracker';

function setup(opts: { catchesTotal?: number } = {}) {
  const events: { name: string; params?: AnalyticsParams }[] = [];
  const props: Record<string, unknown> = {};
  const store = createGameStore(new MemoryPlayerRepo());
  store.setState({ hydrated: true, catchesTotal: opts.catchesTotal ?? 0 });
  let t = 1_000_000;
  const tracker = new SessionTracker({
    analytics: { logEvent: (name, params) => events.push({ name, params }), setUserProperty: (n, v) => (props[n] = v) },
    store,
    now: () => t,
    openedAt: 1_000_000,
  });
  const advance = (ms: number) => (t += ms);
  const names = () => events.map((e) => e.name);
  return { events, props, store, tracker, advance, names };
}

/** The guided first catch: cast, hook, land, then Keep through the store like HomeScreen does. */
function playTutorial(s: ReturnType<typeof setup>) {
  const fish = generateFish(42, 'largemouth_bass', { quality: 'trophy' });
  s.advance(9_000);
  for (const cue of ['cast', 'splash', 'bite', 'hooked'] as FishingCue[]) s.tracker.onCue(cue, true);
  s.advance(12_000);
  s.store.getState().landCatch(fish, 0);
  s.tracker.onCue('landed', true);
  s.advance(3_000);
  const reward = s.store.getState().resolvePendingCatch('keep');
  expect(reward).not.toBeNull();
  return { fish, outcome: s.tracker.onChoice('keep', reward!, fish, true) };
}

describe('SessionTracker: first session (spec §4)', () => {
  it('logs the tutorial in order and ends with the first trophy mounted', () => {
    const s = setup();
    s.tracker.onReady('20261226');
    const { outcome } = playTutorial(s);
    expect(outcome.mountedFirstTrophy).toBe(true);
    expect(s.names()).toEqual([
      'tutorial_begin',
      'tutorial_step',
      'tutorial_step',
      'tutorial_step',
      'loop_complete',
      'tutorial_step',
      'tutorial_step',
      'first_reward_claimed',
      'tutorial_complete',
    ]);
    expect(s.events.filter((e) => e.name === 'tutorial_step').map((e) => e.params?.name)).toEqual(['cast', 'hook', 'reel', 'keep', 'mount']);
    expect(s.events.find((e) => e.name === 'first_reward_claimed')?.params).toMatchObject({ reward: 'first_trophy', sec_since_open: 24 });
    const st = s.store.getState();
    expect(st.collection).toHaveLength(1);
    expect(st.collection[0]?.mounted).toBe(true);
    expect(st.firstSession.tutorialStep).toBe(5);
    expect(st.firstSession.firstRewardAt).not.toBeNull();
  });

  it('never repeats tutorial events after a relaunch', () => {
    const s = setup();
    s.tracker.onReady('20261226');
    playTutorial(s);
    const before = s.events.length;
    // Same store, new tracker: as after killing and reopening the app.
    const again = new SessionTracker({ analytics: { logEvent: (n, p) => s.events.push({ name: n, params: p }), setUserProperty: () => {} }, store: s.store, openedAt: 0 });
    again.onReady('20261226');
    again.onCue('cast', false);
    expect(s.events.length).toBe(before);
  });

  it('a player past the tutorial gets no tutorial events', () => {
    const s = setup({ catchesTotal: 3 });
    s.store.setState({
      firstSession: { firstOpenDay: '20261220', lastOpenDay: '20261225', tutorialStep: 5, firstRewardAt: 1, fishingSessions: 3, firstDailyAttemptAt: null, completedAt: null, surveyShownAt: null, foundUs: null },
    });
    s.tracker.onReady('20261226');
    expect(s.names()).toEqual(['return_visit']);
    expect(s.events[0]?.params).toEqual({ day_bucket: 'd2_6' });
  });

  it('return_visit fires once per later day, never on the first day', () => {
    const s = setup({ catchesTotal: 1 });
    s.tracker.onReady('20261226');
    s.tracker.onReady('20261226');
    expect(s.names()).toEqual([]);
    s.tracker.onReady('20261227');
    s.tracker.onReady('20261227');
    expect(s.events.map((e) => e.params?.day_bucket)).toEqual(['d1']);
  });
});

describe('SessionTracker: loop_complete and perf_sample (spec §7)', () => {
  it('sends one session_summary on background, and nothing without a cast', () => {
    const s = setup({ catchesTotal: 1 });
    s.tracker.onBackground();
    expect(s.names()).toEqual([]);
    for (let i = 0; i < 12; i++) s.tracker.onCue('cast', false);
    s.advance(60_000);
    s.tracker.onBackground();
    s.tracker.onBackground();
    expect(s.names()).toEqual(['loop_complete']);
    expect(s.events[0]?.params).toMatchObject({ kind: 'session_summary', casts: 12, duration_sec: 60 });
  });

  it('a resume after a long gap reports only the foreground time', () => {
    const s = setup({ catchesTotal: 1 });
    s.tracker.onReady('20261226');
    s.tracker.onCue('cast', false);
    s.advance(60_000);
    s.tracker.onBackground();
    s.advance(8 * 3600_000);
    s.tracker.onForeground('20261226');
    s.tracker.onCue('cast', false);
    s.advance(60_000);
    s.tracker.onBackground();
    expect(s.events.map((e) => [e.name, e.params?.duration_sec])).toEqual([
      ['loop_complete', 60],
      ['loop_complete', 60],
    ]);
  });

  it('a resume on the next day logs return_visit d1 exactly once', () => {
    const s = setup({ catchesTotal: 1 });
    s.tracker.onReady('20261226');
    s.tracker.onBackground();
    s.tracker.onForeground('20261227');
    s.tracker.onBackground();
    s.tracker.onForeground('20261227');
    expect(s.events).toEqual([{ name: 'return_visit', params: { day_bucket: 'd1' } }]);
  });

  it('a foreground without a background first (iOS inactive -> active) keeps the session going', () => {
    const s = setup({ catchesTotal: 1 });
    s.tracker.onReady('20261226');
    s.tracker.onCue('cast', false);
    s.advance(30_000);
    s.tracker.onForeground('20261227');
    s.advance(30_000);
    s.tracker.onBackground();
    expect(s.events).toEqual([{ name: 'loop_complete', params: expect.objectContaining({ kind: 'session_summary', duration_sec: 60 }) }]);
  });

  it('caps trophy_kept per session', () => {
    const s = setup({ catchesTotal: 1 });
    const fish = generateFish(7, 'bluegill');
    for (let i = 0; i < TROPHY_KEPT_PER_SESSION + 3; i++) s.tracker.onChoice('keep', { coins: 0, xp: 10 }, fish, false);
    expect(s.names().filter((n) => n === 'loop_complete')).toHaveLength(TROPHY_KEPT_PER_SESSION);
  });

  it('sends perf_sample once, only from a long enough window, and sets device_tier', () => {
    const s = setup({ catchesTotal: 1 });
    expect(s.tracker.samplePerf(Array(PERF_MIN_FRAMES - 1).fill(16.7), 'dpr2')).toBe(false);
    expect(s.tracker.samplePerf(Array(PERF_MIN_FRAMES).fill(16.7), 'dpr2')).toBe(true);
    expect(s.tracker.samplePerf(Array(PERF_MIN_FRAMES).fill(16.7), 'dpr2')).toBe(false);
    expect(s.events).toEqual([{ name: 'perf_sample', params: { fps_avg: 59.9, fps_p5: 59.9, device_tier: 'high', quality_level: 'dpr2' } }]);
    expect(s.props.device_tier).toBe('high');
  });

  it('perf_sample ignores non-finite and zero frame times in fps_avg', () => {
    const s = setup({ catchesTotal: 1 });
    expect(s.tracker.samplePerf([...Array(PERF_MIN_FRAMES).fill(20), 0, NaN, Infinity], 'dpr2')).toBe(true);
    expect(s.events[0]?.params).toMatchObject({ fps_avg: 50, fps_p5: 50 });
  });
});

describe("SessionTracker: Today's Lake and first_session_complete (spec §4, §7)", () => {
  const lake = todaysLake('20270118');

  it('logs one level_start and level_end per attempt, with the best weight so far as the score', () => {
    const s = setup({ catchesTotal: 3 });
    s.tracker.onReady('20270118');
    const small = dailyCastRoll(lake, 0, 4).fish;
    s.tracker.onCue('cast', false, { lake });
    s.tracker.onCue('landed', false, { lake, landed: small });
    s.tracker.onCue('cast', false, { lake });
    s.tracker.onCue('escaped', false, { lake });
    s.tracker.onCue('cast', false, { lake });
    s.tracker.onCue('landed', false, { lake, landed: lake.trophy });
    const level = s.events.filter((e) => e.name.startsWith('level_'));
    expect(level.map((e) => [e.name, e.params?.attempt])).toEqual([
      ['level_start', 1],
      ['level_end', 1],
      ['level_start', 2],
      ['level_end', 2],
      ['level_start', 3],
      ['level_end', 3],
    ]);
    expect(level[0]?.params).toEqual({ level_id: 'lake_20270118', attempt: 1 });
    expect(level[1]?.params).toMatchObject({ result: 'catch', success: true, score: Math.round(small.weightLb * 10) });
    expect(level[3]?.params).toMatchObject({ result: 'miss', success: false, weight_lb_x10: 0, score: Math.round(small.weightLb * 10) });
    expect(level[5]?.params).toMatchObject({ result: 'trophy', score: Math.round(lake.trophy.weightLb * 10) });
  });

  it('a cast reeled back in, or a missed bite, spends the attempt as a miss; cues in between log nothing', () => {
    const s = setup({ catchesTotal: 3 });
    s.tracker.onCue('cast', false, { lake });
    s.tracker.onCue('splash', false, { lake });
    s.tracker.onCue('reeled_in', false, { lake });
    s.tracker.onCue('cast', false, { lake });
    s.tracker.onCue('bite', false, { lake });
    s.tracker.onCue('missed', false, { lake });
    expect(s.names().filter((n) => n.startsWith('level_'))).toEqual(['level_start', 'level_end', 'level_start', 'level_end']);
    expect(s.store.getState().todaysLake.attempts.map((a) => a.result)).toEqual(['miss', 'miss']);
  });

  it('stops at 5 attempts', () => {
    const s = setup({ catchesTotal: 3 });
    for (let i = 0; i < 7; i++) {
      s.tracker.onCue('cast', false, { lake });
      s.tracker.onCue('missed', false, { lake });
    }
    expect(s.names().filter((n) => n === 'level_end')).toHaveLength(5);
  });

  it('an attempt left open by a killed app ends as an abandoned miss on the next launch', () => {
    const s = setup({ catchesTotal: 3 });
    s.tracker.onCue('cast', false, { lake });
    const again = new SessionTracker({ analytics: { logEvent: (n, p) => s.events.push({ name: n, params: p }), setUserProperty: () => {} }, store: s.store, openedAt: 0, now: () => 5 });
    again.onReady('20270118');
    expect(s.events.at(-1)).toEqual({
      name: 'level_end',
      params: { level_id: 'lake_20270118', attempt: 1, result: 'miss', success: false, weight_lb_x10: 0, score: 0, abandoned: true },
    });
  });

  it('first_session_complete fires once: after the tutorial catch, 2 fishing sessions, the first trophy and the first attempt', () => {
    const s = setup();
    s.tracker.onReady('20270118');
    playTutorial(s);
    expect(s.names()).not.toContain('first_session_complete');
    expect(s.store.getState().firstSession.fishingSessions).toBe(1);

    // Same session: a Today's Lake attempt is not yet a second fishing session.
    s.tracker.onCue('cast', false, { lake });
    s.tracker.onCue('missed', false, { lake });
    expect(s.names()).not.toContain('first_session_complete');

    s.tracker.onBackground();
    s.tracker.onForeground('20270118');
    s.advance(1_000);
    s.tracker.onCue('cast', false);
    expect(s.names().filter((n) => n === 'first_session_complete')).toHaveLength(1);
    expect(s.events.find((e) => e.name === 'first_session_complete')?.params).toMatchObject({ fishing_sessions: 2 });
    expect(s.store.getState().firstSession.completedAt).not.toBeNull();

    s.tracker.onBackground();
    s.tracker.onForeground('20270118');
    s.tracker.onCue('cast', false);
    expect(s.names().filter((n) => n === 'first_session_complete')).toHaveLength(1);
  });
});
