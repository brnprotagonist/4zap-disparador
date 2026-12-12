import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/.output/**',
      '**/.eve/**',
      '.worktrees/**',
      'landing/**',
      'docs/design/**',
      '**/.next/**',
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
);
