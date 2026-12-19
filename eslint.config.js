// @ts-check
const eslint = require('@eslint/js');
const { defineConfig } = require('eslint/config');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');
const eslintComments = require('@eslint-community/eslint-plugin-eslint-comments/configs');
const sheriff = require('@sheriff-arch/eslint-plugin-sheriff');
const prettier = require('eslint-config-prettier');
const globals = require('globals');

const noStandaloneTrue = {
  selector: "Property[key.name='standalone'][value.value=true]",
  message: 'Components are standalone by default in Angular 22; remove `standalone: true`.',
};
const ONLY_REPOSITORIES =
  'Only a *.repository.ts talks to Supabase (rule 1 of architecture-rules.md).';
const noTestHelpers = {
  group: ['**/supabase/testing/*', './testing/*'],
  message: 'A test helper: only a *.spec.ts imports it.',
};

// Each rule here has its line in "What the lint enforces" in context/architecture-rules.md.
module.exports = defineConfig([
  {
    // A disable comment that no longer suppresses anything fails the lint,
    // so the disables below are removed together with the code they excuse.
    linterOptions: { reportUnusedDisableDirectives: 'error' },
  },
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
      eslintComments.recommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'app', style: 'camelCase' },
      ],
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: 'app', style: 'kebab-case' },
      ],
      // Every eslint-disable says why ("-- reason"), and names the spec that removes it.
      '@eslint-community/eslint-comments/require-description': ['error', { ignore: [] }],
      // A file-level disable at the top (max-lines) needs no matching eslint-enable.
      '@eslint-community/eslint-comments/disable-enable-pair': ['error', { allowWholeFile: true }],
      // Logging goes through the logger (feature 13), never console.* directly.
      'no-console': 'error',
      // OnPush is the default; ChangeDetectionStrategy.Eager only with a disable comment that says why.
      '@angular-eslint/prefer-on-push-component-change-detection': 'error',
      'no-restricted-syntax': ['error', noStandaloneTrue],
      // Size limits from "Size limits" in context/coding-standards.md.
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 40, skipBlankLines: true, skipComments: true }],
      complexity: ['error', 10],
    },
  },
  {
    // Generated from the database schema by `npm run db:types`; never edited by hand.
    ignores: ['src/app/core/supabase/database.types.ts'],
  },
  {
    // The boundaries between folders (sheriff.config.ts).
    files: ['src/**/*.ts'],
    extends: [sheriff.configs.all],
  },
  {
    // The files that may use the Supabase client, but not its fake. The block below bans both
    // everywhere else.
    files: ['src/app/core/supabase/**/*.ts', 'src/app/**/*.repository.ts'],
    ignores: ['**/*.spec.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [noTestHelpers] }] },
  },
  {
    // Only repositories talk to Supabase. Sheriff sees folders, not single files or npm packages.
    files: ['src/app/**/*.ts'],
    ignores: ['src/app/core/supabase/**', '**/*.repository.ts', '**/*.spec.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@supabase/*', '**/supabase-client'],
              message: ONLY_REPOSITORIES,
            },
            noTestHelpers,
          ],
        },
      ],
      // The rule above does not see `import()`. This replaces the options of the general block,
      // so the ban on `standalone: true` is repeated.
      'no-restricted-syntax': [
        'error',
        noStandaloneTrue,
        {
          selector: 'ImportExpression[source.value=/^@supabase\\u002F|supabase-client$/]',
          message: ONLY_REPOSITORIES,
        },
      ],
    },
  },
  {
    // Tests may be long and may log; the size limits and no-console do not apply.
    files: ['**/*.spec.ts', 'supabase/tests/**/*.ts'],
    rules: {
      'no-console': 'off',
      'max-lines': 'off',
      'max-lines-per-function': 'off',
      complexity: 'off',
    },
  },
  {
    // The browser tests. A Playwright call without `await` runs at a random moment and makes
    // the test flaky; only a rule with type information can see it.
    files: ['e2e/**/*.ts', 'playwright.config.ts'],
    languageOptions: {
      parserOptions: { project: ['./tsconfig.e2e.json'], tsconfigRootDir: __dirname },
    },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
  {
    // Node scripts (the deploy) and the tool configs in the repo root: the deploy path is
    // linted like the app. CLI scripts report on stdout and stderr, so console is allowed.
    files: ['scripts/**/*.mjs', '*.{js,mjs}'],
    extends: [eslint.configs.recommended, eslintComments.recommended],
    languageOptions: { globals: globals.node },
    rules: {
      '@eslint-community/eslint-comments/require-description': ['error', { ignore: [] }],
    },
  },
  {
    files: ['**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {},
  },
  // Turns off every rule that would fight Prettier; must stay last.
  prettier,
]);
