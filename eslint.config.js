const { defineConfig, globalIgnores } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo,
  { rules: { semi: ['error', 'always'], quotes: ['error', 'single', { avoidEscape: true, allowTemplateLiterals: true }] } },
  globalIgnores(['node_modules/', '.expo/', 'dist/', 'ios/', 'android/', '.worktrees/', '.trinity/']),
]);
