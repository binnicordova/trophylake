// The QA APK switch (AIN-154): only the exact build-time value '1' turns the bridge on in a release build.
describe('QA_BRIDGE_BUILD', () => {
  const original = process.env.EXPO_PUBLIC_QA_BRIDGE;
  afterEach(() => {
    if (original === undefined) delete process.env.EXPO_PUBLIC_QA_BRIDGE;
    else process.env.EXPO_PUBLIC_QA_BRIDGE = original;
  });

  const load = (value: string | undefined): boolean => {
    if (value === undefined) delete process.env.EXPO_PUBLIC_QA_BRIDGE;
    else process.env.EXPO_PUBLIC_QA_BRIDGE = value;
    let flag = false;
    jest.isolateModules(() => {
      flag = (require('./index') as typeof import('./index')).QA_BRIDGE_BUILD;
    });
    return flag;
  };

  it('is off in a store build (variable unset)', () => {
    expect(load(undefined)).toBe(false);
  });

  it('is off for any value but 1', () => {
    expect(load('0')).toBe(false);
    expect(load('true')).toBe(false);
    expect(load('')).toBe(false);
  });

  it('is on in the QA APK', () => {
    expect(load('1')).toBe(true);
  });
});
