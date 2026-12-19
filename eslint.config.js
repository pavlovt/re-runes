// Lint of the repository's own code: the sources of the packages and the scripts. The type checker
// (`npm run typecheck`) covers names and types, so those rules of ESLint are off.
import js from '@eslint/js';
import parser from '@typescript-eslint/parser';

export default [
  { ignores: ['**/dist/**', '**/node_modules/**', '**/coverage/**', 'examples/**', 'docs/**', 'notes/**'] },
  js.configs.recommended,
  {
    files: ['packages/*/src/**/*.{ts,tsx}', 'scripts/**/*.mjs', 'packages/*/scripts/**/*.mjs'],
    languageOptions: { parser, ecmaVersion: 'latest', sourceType: 'module' },
    rules: {
      'no-undef': 'off',
      'no-unused-vars': 'off',
      // TypeScript overloads are declarations of one name.
      'no-redeclare': 'off',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-debugger': 'error',
      'no-console': ['error', { allow: ['warn', 'error', 'log', 'groupCollapsed', 'groupEnd', 'info', 'debug'] }],
    },
  },
];
