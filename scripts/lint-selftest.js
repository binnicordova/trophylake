// Proves the spec §9 vendor rule is wired: a vendor import outside src/data/adapters/** must fail,
// and the same import inside an adapter must pass. Run by CI (`npm run lint:selftest`).
const { ESLint } = require('eslint');

const CODE = "import AsyncStorage from '@react-native-async-storage/async-storage';\nexport const s = AsyncStorage;\n";
const cases = [
  { filePath: 'src/ui/screens/Bad.ts', expectError: true },
  { filePath: 'src/game/Bad.ts', expectError: true },
  { filePath: 'src/data/adapters/local/Good.ts', expectError: false },
];

(async () => {
  const eslint = new ESLint({ cwd: process.cwd() });
  let failed = 0;
  for (const c of cases) {
    const [result] = await eslint.lintText(CODE, { filePath: c.filePath });
    const hit = result.messages.some((m) => m.ruleId === 'no-restricted-imports');
    const ok = hit === c.expectError;
    if (!ok) failed += 1;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.filePath}: vendor import ${hit ? 'blocked' : 'allowed'}`);
  }
  if (failed) {
    console.error(`${failed} vendor-rule self-test case(s) failed`);
    process.exit(1);
  }
})();
