import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Só as regras puras (sem telas): rápido e sem precisar de celular ou navegador.
export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: { include: ['tests/**/*.test.ts'] },
});
