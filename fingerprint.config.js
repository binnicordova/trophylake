/** @type {import('expo/fingerprint').Config} */
module.exports = {
  // google-services.json exists only on build machines (GOOGLE_SERVICES_JSON, see app.config.js).
  // Leave it out so CI, which never has it, computes the same runtime as the build.
  ignorePaths: ['**/google-services.json'],
  // firebase.json is read by the React Native Firebase Gradle scripts (advertising ID off, ad
  // signals off), so a change to it needs a new store build.
  extraSources: [{ type: 'file', filePath: 'firebase.json', reasons: ['rnfirebaseJson'] }],
};
