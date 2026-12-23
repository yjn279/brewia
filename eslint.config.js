const { defineConfig, globalIgnores } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo,
  { rules: { semi: ['error', 'always'], quotes: ['error', 'single', { avoidEscape: true, allowTemplateLiterals: true }] } },
  // cloudflare: で始まるモジュールは Workers の実行環境が持ち、型は worker/cloudflare.d.ts に書く。
  { files: ['worker/**'], rules: { 'import/no-unresolved': ['error', { ignore: ['^cloudflare:'] }] } },
  globalIgnores(['node_modules/', '.expo/', 'dist/', 'ios/', 'android/', '.worktrees/', '.trinity/']),
]);
