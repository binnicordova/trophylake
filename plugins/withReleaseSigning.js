// Local (Plan B) store builds: sign `release` with the Play upload key instead of the template's
// debug key. Nothing secret lives in the repo: the keystore path and passwords come from Gradle
// properties, usually passed as ORG_GRADLE_PROJECT_* environment variables (docs/release.md).
//
//   TL_UPLOAD_STORE_FILE       absolute path to the upload keystore (PKCS12, outside the repo)
//   TL_UPLOAD_STORE_PASSWORD   keystore password
//   TL_UPLOAD_KEY_PASSWORD     key password
//   TL_UPLOAD_KEY_ALIAS        optional, default "upload"
//
// Without TL_UPLOAD_STORE_FILE the build is unchanged (debug-signed release, as before), and EAS
// Build keeps applying its own credentials.
const { withAppBuildGradle } = require('expo/config-plugins');

const TAG = '// @generated withReleaseSigning';

const BLOCK = `
${TAG}: upload-key signing for local release builds (plugins/withReleaseSigning.js)
if (project.hasProperty('TL_UPLOAD_STORE_FILE')) {
    android.signingConfigs.create('upload') {
        storeFile file(project.property('TL_UPLOAD_STORE_FILE'))
        storeType 'pkcs12'
        storePassword project.property('TL_UPLOAD_STORE_PASSWORD')
        keyAlias project.findProperty('TL_UPLOAD_KEY_ALIAS') ?: 'upload'
        keyPassword project.property('TL_UPLOAD_KEY_PASSWORD')
    }
    android.buildTypes.release.signingConfig = android.signingConfigs.upload
}
`;

function addReleaseSigning(contents) {
  if (contents.includes(TAG)) return contents;
  return `${contents.trimEnd()}\n${BLOCK}`;
}

const withReleaseSigning = (config) =>
  withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('withReleaseSigning: expected a Groovy android/app/build.gradle');
    }
    cfg.modResults.contents = addReleaseSigning(cfg.modResults.contents);
    return cfg;
  });

module.exports = withReleaseSigning;
module.exports.addReleaseSigning = addReleaseSigning;
