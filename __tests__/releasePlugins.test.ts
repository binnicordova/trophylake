/* eslint-disable @typescript-eslint/no-require-imports */
const { addReleaseSigning } = require('../plugins/withReleaseSigning');
const { setChannelHeader } = require('../plugins/withUpdatesChannel');

const GRADLE = `android {
    signingConfigs {
        debug { storeFile file('debug.keystore') }
    }
    buildTypes {
        release { signingConfig signingConfigs.debug }
    }
}
`;

describe('withReleaseSigning', () => {
  it('appends an upload signing config that only applies when TL_UPLOAD_STORE_FILE is set', () => {
    const out: string = addReleaseSigning(GRADLE);
    expect(out.startsWith(GRADLE.trimEnd())).toBe(true);
    expect(out).toContain("if (project.hasProperty('TL_UPLOAD_STORE_FILE')) {");
    expect(out).toContain('android.buildTypes.release.signingConfig = android.signingConfigs.upload');
    // No secrets or paths in the generated Gradle: everything comes from properties.
    expect(out).not.toMatch(/storePassword ['"]/);
  });

  it('is idempotent', () => {
    const once: string = addReleaseSigning(GRADLE);
    expect(addReleaseSigning(once)).toBe(once);
  });
});

describe('withUpdatesChannel', () => {
  const manifest = () => ({
    manifest: { $: {}, application: [{ $: { 'android:name': '.MainApplication' }, 'meta-data': [] }] },
  });
  const headers = (m: ReturnType<typeof manifest>) =>
    (m.manifest.application[0]?.['meta-data'] as { $: Record<string, string> }[]).find(
      (item) => item.$['android:name'] === 'expo.modules.updates.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY',
    )?.$['android:value'];

  it('sets the expo-channel-name request header', () => {
    const m = setChannelHeader(manifest(), 'production');
    expect(JSON.parse(headers(m) ?? '{}')).toEqual({ 'expo-channel-name': 'production' });
  });

  it('rejects a malformed channel name', () => {
    expect(() => setChannelHeader(manifest(), 'Prod"uction')).toThrow(/invalid channel/);
  });
});
