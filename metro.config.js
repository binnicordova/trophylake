// Learn more https://docs.expo.dev/guides/customizing-metro
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// three >= r18x ships `build/three.cjs` as a deprecated shim that calls
// `process.emitWarning`, which does not exist in React Native, so the app
// crashes at module load ("undefined is not a function"). The native CJS build of
// @react-three/fiber does `require('three')`, which hits that shim. Always resolve
// the bare `three` specifier to the ES module build instead (found in the AIN-65 spike).
const THREE_MODULE = path.join(__dirname, 'node_modules/three/build/three.module.js');

const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'three') {
    return { type: 'sourceFile', filePath: THREE_MODULE };
  }
  return upstream ? upstream(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
