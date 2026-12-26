import { daysBetween, deviceTierFor, emptyTally, fpsP5, returnBucket, sessionSummaryParams, tallyChoice, tallyCue, TUTORIAL_STEPS } from './firstSession';

describe('return visit buckets (spec §7)', () => {
  it('counts whole UTC days, across months and years', () => {
    expect(daysBetween('20261231', '20270101')).toBe(1);
    expect(daysBetween('20270228', '20270301')).toBe(1);
    expect(daysBetween('20261226', '20261226')).toBe(0);
    expect(daysBetween('bad', '20261226')).toBeNaN();
  });

  it.each([
    ['20261226', null],
    ['20261227', 'd1'],
    ['20261228', 'd2_6'],
    ['20270101', 'd2_6'],
    ['20270102', 'd7'],
    ['20270103', 'd8_29'],
    ['20270124', 'd8_29'],
    ['20270125', 'd30p'],
    ['20261225', null], // clock moved back
  ])('first open 20261226, opened %s -> %s', (today, bucket) => {
    expect(returnBucket('20261226', today)).toBe(bucket);
  });
});

describe('session tally (loop_complete session_summary)', () => {
  it('sums a session and reports it once, never per cast', () => {
    let t = emptyTally(1_000);
    for (const cue of ['cast', 'splash', 'bite', 'hooked', 'landed', 'cast', 'missed', 'cast', 'hooked', 'escaped'] as const) t = tallyCue(t, cue);
    t = tallyChoice(t, 'keep', { coins: 0, xp: 20 }, 3.52);
    expect(sessionSummaryParams(t, 91_400)).toEqual({
      kind: 'session_summary',
      casts: 3,
      catches: 1,
      escaped: 1,
      missed: 1,
      kept: 1,
      released: 0,
      sold: 0,
      coins: 0,
      xp: 20,
      best_lb_x10: 35,
      duration_sec: 90,
    });
  });

  it('has nothing to report without a cast', () => {
    expect(sessionSummaryParams(emptyTally(0), 60_000)).toBeNull();
  });

  it('ignores a non-finite weight', () => {
    const t = tallyChoice(emptyTally(0), 'sell', { coins: 12, xp: 5 }, Number.NaN);
    expect(t.bestWeightLb).toBe(0);
    expect(t.coins).toBe(12);
  });
});

describe('perf_sample numbers', () => {
  it('fps_p5 is 1000 over the 95th-percentile frame time', () => {
    const times = [...Array(95).fill(16.7), ...Array(5).fill(40)];
    expect(fpsP5(times)).toBe(25);
    expect(fpsP5(Array(100).fill(16.7))).toBe(59.9);
    expect(fpsP5([])).toBe(0);
  });

  it('maps smoothness to a coarse tier', () => {
    expect(deviceTierFor(58)).toBe('high');
    expect(deviceTierFor(35)).toBe('mid');
    expect(deviceTierFor(20)).toBe('low');
  });
});

it('the tutorial has five steps, ending with the mounted trophy', () => {
  expect(TUTORIAL_STEPS).toEqual(['cast', 'hook', 'reel', 'keep', 'mount']);
});
