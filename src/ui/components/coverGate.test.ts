import { COVER_MAX_MS, createCoverGate } from './coverGate';

describe('startup cover gate', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('lifts once on the warm-up, and the timeout does nothing after it', () => {
    const onLift = jest.fn();
    const gate = createCoverGate(onLift);
    jest.advanceTimersByTime(300);
    gate.warm();
    gate.warm();
    jest.advanceTimersByTime(COVER_MAX_MS);
    expect(onLift).toHaveBeenCalledTimes(1);
    expect(onLift).toHaveBeenCalledWith('warm');
  });

  it('lifts on wall-clock time when the lake never draws a frame', () => {
    const onLift = jest.fn();
    createCoverGate(onLift);
    jest.advanceTimersByTime(COVER_MAX_MS - 1);
    expect(onLift).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(onLift).toHaveBeenCalledWith('timeout');
  });

  it('a late warm-up after the timeout does not lift again', () => {
    const onLift = jest.fn();
    const gate = createCoverGate(onLift, 1000);
    jest.advanceTimersByTime(1000);
    gate.warm();
    expect(onLift).toHaveBeenCalledTimes(1);
    expect(onLift).toHaveBeenCalledWith('timeout');
  });

  it('never lifts after dispose (unmount)', () => {
    const onLift = jest.fn();
    const gate = createCoverGate(onLift);
    gate.dispose();
    jest.advanceTimersByTime(COVER_MAX_MS * 2);
    gate.warm();
    expect(onLift).not.toHaveBeenCalled();
  });
});
