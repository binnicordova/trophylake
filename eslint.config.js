// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

// Spec §9 "Repository layer": vendor SDKs live only in src/data/adapters/**.
// Everything else talks to the interfaces in src/data/ (see docs/architecture.md).
// Keep this list in sync with docs/architecture.md "Vendor SDKs".
const VENDOR_SDKS = [
  'firebase',
  'firebase/*',
  '@react-native-firebase/*',
  'react-native-purchases',
  'react-native-purchases-*',
  '@revenuecat/*',
  '@react-native-async-storage/async-storage',
  'expo-sqlite',
  'expo-sqlite/*',
  'expo-secure-store',
  'expo-file-system',
  'expo-file-system/*',
  'expo-sharing',
  'expo-updates',
  'expo-store-review',
  'expo-notifications',
  'expo-tracking-transparency',
  'react-native-view-shot',
];

const vendorRule = {
  group: VENDOR_SDKS,
  message: 'Vendor SDKs are only allowed in src/data/adapters/**. Use a repository interface from src/data instead (spec §9).',
};

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'dist-check/*', '.expo/*', 'coverage/*'],
  },
  {
    files: ['src/**/*.{ts,tsx,js,jsx}'],
    ignores: ['src/data/adapters/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [vendorRule] }],
    },
  },
  {
    // Route files stay thin: they render a src/ui/screens component and nothing else.
    files: ['src/app/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            vendorRule,
            {
              group: ['**/data/**', '**/game/**', '**/scene/**', 'react-native', 'react-native-*'],
              message: 'Route files stay thin: render a src/ui/screens component.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['__tests__/**', '**/*.test.{ts,tsx}', 'scripts/**'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
]);
