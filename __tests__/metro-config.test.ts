/**
 * @jest-environment node
 */
import path from 'path';

// The AIN-65 spike gotcha: three's cjs shim calls process.emitWarning and crashes React Native.
// metro.config.js must always resolve the bare `three` import to the ES module build.
describe('metro.config.js', () => {
  const config = require('../metro.config.js');

  it('resolves `three` to three/build/three.module.js', () => {
    const resolved = config.resolver.resolveRequest({} as never, 'three', 'android');
    expect(resolved).toEqual({
      type: 'sourceFile',
      filePath: path.join(__dirname, '..', 'node_modules/three/build/three.module.js'),
    });
  });

  it('passes every other module to the default resolver', () => {
    const resolveRequest = jest.fn(() => ({ type: 'empty' }));
    config.resolver.resolveRequest({ resolveRequest } as never, 'three/examples/jsm/foo', 'android');
    expect(resolveRequest).toHaveBeenCalled();
  });
});
