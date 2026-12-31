// release/store-builds.json records store binaries that EAS doesn't list (local Plan B builds).
// The v* tag guard in .github/workflows/eas-update.yml publishes a production update only when the
// tagged commit's fingerprint equals one of these runtimes or a finished EAS production build's.
type StoreBuild = {
  version: string;
  versionCode: number;
  channel: string;
  runtimeVersion: string;
  commit: string;
  uploaded: string;
};

const { android } = require('../release/store-builds.json') as { android: StoreBuild[] };

describe('release/store-builds.json', () => {
  it('has an android list', () => {
    expect(Array.isArray(android)).toBe(true);
  });

  it('records each binary with its fingerprint runtime, version code, channel and build commit', () => {
    for (const build of android) {
      expect(build.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(Number.isInteger(build.versionCode) && build.versionCode > 0).toBe(true);
      expect(['production', 'preview']).toContain(build.channel);
      // Same shape the guard checks: `expo-updates fingerprint:generate` prints a 40-hex hash.
      expect(build.runtimeVersion).toMatch(/^[0-9a-f]{40}$/);
      expect(build.commit).toMatch(/^[0-9a-f]{40}$/);
      expect(build.uploaded).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('never reuses a version code', () => {
    const codes = android.map((build) => build.versionCode);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
