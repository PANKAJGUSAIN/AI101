import js from '@eslint/js'
import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'

export default defineConfig({
  files: ['src/**/*.ts', 'tests/**/*.ts'],
  extends: [js.configs.recommended, tseslint.configs.recommended],
}, {
  files: ['tests/**/*.ts'],
  rules: {
    // Tests set up mock credentials before loading backend modules.
    '@typescript-eslint/no-require-imports': 'off',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
  },
})
