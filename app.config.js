// The dynamic part of the Expo config. Everything static lives in app.json.
//
// Firebase's google-services.json is never committed. Build machines point GOOGLE_SERVICES_JSON
// at a copy outside the repo: an EAS "file" environment variable for EAS builds, or a local path
// for a Plan B Gradle build (docs/release.md). Without it, `expo prebuild` stops with
// "Path to google-services.json is not defined", which is what a release build should do.
// fingerprint.config.js keeps the file out of the runtime fingerprint, so CI (no file) and the
// build machine (file) compute the same runtime version.
module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    ...(process.env.GOOGLE_SERVICES_JSON ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}),
  },
});
