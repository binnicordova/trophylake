// Proves the no-restricted-imports rules in eslint.config.js are wired. Run by CI (`npm run lint:selftest`).
// - Spec §9 vendor rule: a vendor import outside src/data/adapters/** must fail, and the same import
//   inside an adapter must pass.
// - Thin routes: a src/app/** file may import a src/ui/screens component, but not src/data, src/game,
//   src/scene (including their folder-index barrels), react-native or the 3D stack.
const { ESLint } = require('eslint');

const importOf = (specifier) => `import x from '${specifier}';\nexport default x;\n`;
const VENDOR = importOf('@react-native-async-storage/async-storage');

const cases = [
  // Vendor rule
  { name: 'vendor import in a screen', filePath: 'src/ui/screens/Bad.ts', code: VENDOR, expectError: true },
  { name: 'vendor import in game logic', filePath: 'src/game/Bad.ts', code: VENDOR, expectError: true },
  { name: 'vendor import in an adapter', filePath: 'src/data/adapters/local/Good.ts', code: VENDOR, expectError: false },
  { name: 'vendor import in a route', filePath: 'src/app/x.tsx', code: VENDOR, expectError: true },

  // Thin routes
  { name: 'route imports a screen', filePath: 'src/app/x.tsx', code: importOf('../ui/screens/HomeScreen'), expectError: false },
  { name: 'nested route imports a screen', filePath: 'src/app/a/x.tsx', code: importOf('../../ui/screens/HomeScreen'), expectError: false },
  { name: 'route imports the data barrel', filePath: 'src/app/x.tsx', code: importOf('../data'), expectError: true },
  { name: 'nested route imports the data barrel', filePath: 'src/app/a/x.tsx', code: importOf('../../data'), expectError: true },
  { name: 'route imports @/data', filePath: 'src/app/x.tsx', code: importOf('@/data'), expectError: true },
  { name: 'route imports a data file', filePath: 'src/app/x.tsx', code: importOf('../data/types'), expectError: true },
  { name: 'route imports the game barrel', filePath: 'src/app/x.tsx', code: importOf('../game'), expectError: true },
  { name: 'route imports the scene barrel', filePath: 'src/app/x.tsx', code: importOf('../scene'), expectError: true },
  { name: 'route imports react-native', filePath: 'src/app/x.tsx', code: importOf('react-native'), expectError: true },
  { name: 'route imports three', filePath: 'src/app/x.tsx', code: importOf('three'), expectError: true },
  { name: 'route imports @react-three/fiber', filePath: 'src/app/x.tsx', code: importOf('@react-three/fiber'), expectError: true },
  { name: 'route imports expo-gl', filePath: 'src/app/x.tsx', code: importOf('expo-gl'), expectError: true },
  // The route rule is scoped to src/app: screens may use the data barrel.
  { name: 'screen imports the data barrel', filePath: 'src/ui/screens/Ok.tsx', code: importOf('../../data'), expectError: false },
];

(async () => {
  const eslint = new ESLint({ cwd: process.cwd() });
  let failed = 0;
  for (const c of cases) {
    const [result] = await eslint.lintText(c.code, { filePath: c.filePath });
    const fatal = result.messages.find((m) => m.fatal);
    const hit = result.messages.some((m) => m.ruleId === 'no-restricted-imports');
    // A parse error must never count as "allowed".
    const ok = !fatal && hit === c.expectError;
    if (!ok) failed += 1;
    const outcome = fatal ? `parse error: ${fatal.message}` : hit ? 'blocked' : 'allowed';
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.name} (${c.filePath}): ${outcome}`);
  }
  if (failed) {
    console.error(`${failed} of ${cases.length} lint-rule self-test case(s) failed`);
    process.exit(1);
  }
  console.log(`${cases.length} lint-rule self-test cases passed`);
})();
