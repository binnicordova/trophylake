// Local (Plan B) store builds: bake the EAS Update channel into the binary, the way EAS Build does
// for its builds. Without the `expo-channel-name` request header, the update server can't tell
// which channel the app is on, and the binary never receives an EAS Update.
//
//   TL_UPDATES_CHANNEL=production npx expo prebuild --platform android --clean
//
// The channel comes from the environment at prebuild time, not from app.json, so the Expo config
// (and the runtime fingerprint) is the same on CI and on the build machine. Without the variable,
// nothing changes. This plugin runs after expo-updates' own manifest step, so it wins.
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const KEY = 'expo.modules.updates.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY';
const CHANNEL = /^[a-z0-9][a-z0-9-_]{0,62}$/;

function setChannelHeader(manifest, channel) {
  if (!CHANNEL.test(channel)) throw new Error(`withUpdatesChannel: invalid channel name "${channel}"`);
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, KEY, JSON.stringify({ 'expo-channel-name': channel }));
  return manifest;
}

const withUpdatesChannel = (config) =>
  withAndroidManifest(config, (cfg) => {
    const channel = process.env.TL_UPDATES_CHANNEL;
    if (channel) cfg.modResults = setChannelHeader(cfg.modResults, channel);
    return cfg;
  });

module.exports = withUpdatesChannel;
module.exports.setChannelHeader = setChannelHeader;
