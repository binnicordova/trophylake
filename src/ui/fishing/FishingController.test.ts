import { gearStats } from '../../config/economy';
import type { Fish } from '../../game/fish';
import { FishingController, RESULT_MESSAGE_SEC } from './FishingController';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

const UP = { dx: 0, dy: -200 };

function setup(opts: { tutorial?: boolean; canCast?: () => boolean; landOk?: boolean; bots?: boolean } = {}) {
  const landed: Fish[] = [];
  const controller = new FishingController({
    context: () => ({ sessionSeed: 42, gear: gearStats({ rod: 0, reel: 0, line: 0, lure: 0, boat: 0 }), tutorial: opts.tutorial ?? false }),
    canCast: opts.canCast ?? (() => true),
    onLanded: (fish) => {
      landed.push(fish);
      return opts.landOk ?? true;
    },
    autoReel: () => opts.bots ?? false,
    autoHook: () => opts.bots ?? false,
  });
  return { controller, landed };
}

/** Runs the clock at 60 fps until `until` is true or `maxSec` passes. */
function run(c: FishingController, until: () => boolean, maxSec = 40, hold?: (t: number) => boolean) {
  for (let t = 0; t < maxSec && !until(); t += 1 / 60) {
    if (hold) c.setHolding(hold(t));
    c.tick(1 / 60);
  }
}

it('plays the tutorial cast through to a landed fish with no reel input', () => {
  const { controller: c, landed } = setup({ tutorial: true });
  expect(c.cast(UP)).toBe(true);
  expect(c.snapshot().phase).toBe('casting');
  run(c, () => c.state.phase === 'bite');
  expect(c.snapshot().tutorial).toBe(true);
  c.hook();
  expect(c.snapshot().phase).toBe('fighting');
  run(c, () => c.state.phase === 'landed', 25);
  expect(c.state.phase).toBe('landed');
  expect(landed).toHaveLength(1);
  expect(landed[0]!.speciesId).toBe('largemouth_bass');
  // Landed stays put (the result card) until the catch is resolved.
  run(c, () => false, 5);
  expect(c.state.phase).toBe('landed');
  expect(landed).toHaveLength(1);
  c.next();
  expect(c.state).toEqual({ phase: 'idle', castIndex: 1 });
});

it('with the auto_hook and auto_reel bots on, hooks the bite on its first frame and lands the fish', () => {
  const { controller: c, landed } = setup({ bots: true });
  c.cast(UP);
  const phases = new Set<string>();
  run(c, () => {
    phases.add(c.state.phase);
    return c.state.phase === 'landed' || c.state.phase === 'escaped' || c.state.phase === 'missed';
  }, 120);
  expect(phases.has('bite')).toBe(true);
  expect(c.state.phase).toBe('landed');
  expect(landed).toHaveLength(1);
});

it('starts each fight with fresh HUD values, not a full ring from the last landed fish', () => {
  const { controller: c } = setup({ tutorial: true });
  c.cast(UP);
  run(c, () => c.state.phase === 'bite');
  c.hook();
  run(c, () => c.state.phase === 'landed', 25);
  expect((c.progress as unknown as { __getValue(): number }).__getValue()).toBe(1);
  c.next();
  c.cast(UP);
  run(c, () => c.state.phase === 'bite');
  c.hook();
  expect(c.state.phase).toBe('fighting');
  expect((c.progress as unknown as { __getValue(): number }).__getValue()).toBeLessThan(0.05);
});

it('moves on instead of sitting on a landed fish the store refused', () => {
  const { controller: c, landed } = setup({ tutorial: true, landOk: false });
  c.cast(UP);
  run(c, () => c.state.phase === 'bite');
  c.hook();
  run(c, () => c.state.phase !== 'fighting', 25);
  expect(landed).toHaveLength(1);
  expect(c.state.phase).toBe('idle');
});

it("won't cast while a catch waits on the result card, or for a stray tap", () => {
  const { controller: c } = setup({ canCast: () => false });
  expect(c.cast(UP)).toBe(false);
  const free = setup().controller;
  expect(free.cast({ dx: 0, dy: -10 })).toBe(false);
  expect(free.state.phase).toBe('idle');
});

it('shows a missed bite for a moment, then is ready to cast again', () => {
  const { controller: c, landed } = setup();
  c.cast(UP);
  run(c, () => c.state.phase === 'bite');
  run(c, () => c.state.phase === 'missed', 2);
  expect(c.snapshot().phase).toBe('missed');
  run(c, () => c.state.phase === 'idle', RESULT_MESSAGE_SEC + 0.5);
  expect(c.state.phase).toBe('idle');
  expect(landed).toHaveLength(0);
});

it('force-bites only with a line out (debug bridge)', () => {
  const { controller: c } = setup();
  expect(c.forceBite()).toBe(false);
  c.cast(UP);
  run(c, () => c.state.phase === 'waiting');
  expect(c.forceBite()).toBe(true);
  expect(c.state.phase).toBe('bite');
});

it('tells React only about phase and zone changes, not every frame', () => {
  const { controller: c } = setup({ tutorial: true });
  let renders = 0;
  c.subscribe(() => renders++);
  c.cast(UP);
  run(c, () => c.state.phase === 'bite');
  c.hook();
  let frames = 0;
  run(c, () => c.state.phase === 'landed', 25, (t) => {
    frames++;
    return Math.floor(t * 2) % 2 === 0;
  });
  expect(c.state.phase).toBe('landed');
  expect(frames).toBeGreaterThan(200);
  expect(renders).toBeLessThan(frames / 5);
});

it('lets go of the aim preview after the cast', () => {
  const { controller: c } = setup();
  c.setAim({ dx: 30, dy: -150 });
  expect(c.aim?.power).toBeGreaterThan(0);
  c.cast({ dx: 30, dy: -150 });
  expect(c.aim).toBeNull();
});
