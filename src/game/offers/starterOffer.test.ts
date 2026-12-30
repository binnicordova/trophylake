import { shouldAutoShowStarter, starterHoursLeft, starterPhase, type StarterInputs } from './starterOffer';

const H = 3_600_000;
const T0 = Date.UTC(2027, 0, 5, 18, 0, 0);
const base: StarterInputs = { enabled: true, triggerLevel: 1, level: 1, completedAt: T0, windowHours: 72, now: T0 };

describe('starterPhase', () => {
  it('is hidden before first_session_complete', () => {
    expect(starterPhase({ ...base, completedAt: null })).toBe('hidden');
  });

  it('is hidden when starter_offer_enabled is off', () => {
    expect(starterPhase({ ...base, enabled: false })).toBe('hidden');
  });

  it('waits for starter_trigger_level', () => {
    expect(starterPhase({ ...base, triggerLevel: 3, level: 2 })).toBe('hidden');
    expect(starterPhase({ ...base, triggerLevel: 3, level: 3 })).toBe('window');
    // 0 or less means level 1.
    expect(starterPhase({ ...base, triggerLevel: 0 })).toBe('window');
  });

  it('opens a 72-hour window at first_session_complete, then stays in the Shop', () => {
    expect(starterPhase(base)).toBe('window');
    expect(starterPhase({ ...base, now: T0 + 24 * H })).toBe('window'); // the day-1 return
    expect(starterPhase({ ...base, now: T0 + 72 * H - 1 })).toBe('window');
    expect(starterPhase({ ...base, now: T0 + 72 * H })).toBe('shop');
    expect(starterPhase({ ...base, now: T0 + 30 * 24 * H })).toBe('shop');
  });

  it('ignores a corrupt completedAt', () => {
    expect(starterPhase({ ...base, completedAt: Number.NaN })).toBe('hidden');
  });
});

describe('starterHoursLeft', () => {
  it('rounds up, so each value shows for exactly one hour, from 72', () => {
    expect(starterHoursLeft(T0, T0, 72)).toBe(72);
    expect(starterHoursLeft(T0, T0 + 1, 72)).toBe(72);
    expect(starterHoursLeft(T0, T0 + H, 72)).toBe(71);
    expect(starterHoursLeft(T0, T0 + 30 * H + 1, 72)).toBe(42);
    expect(starterHoursLeft(T0, T0 + 70 * H + 1, 72)).toBe(2);
  });

  it('shows 1h in the last hour, never 0', () => {
    expect(starterHoursLeft(T0, T0 + 71 * H, 72)).toBe(1);
    expect(starterHoursLeft(T0, T0 + 72 * H - 60_000, 72)).toBe(1);
    expect(starterHoursLeft(T0, T0 + 72 * H, 72)).toBe(1);
  });

  it('never goes above the window when the clock is set back', () => {
    expect(starterHoursLeft(T0, T0 - 10 * H, 72)).toBe(72);
  });
});

describe('shouldAutoShowStarter', () => {
  it('shows once per session, only inside the window', () => {
    expect(shouldAutoShowStarter('window', false)).toBe(true);
    expect(shouldAutoShowStarter('window', true)).toBe(false);
    expect(shouldAutoShowStarter('shop', false)).toBe(false);
    expect(shouldAutoShowStarter('hidden', false)).toBe(false);
  });
});
