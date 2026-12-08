import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import reRunes from '@re-runes/react/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // re-runes first: React Compiler must see what it writes.
  plugins: [reRunes(), react(), babel({ presets: [reactCompilerPreset()] })],
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
  // For the test that errors point to the original line.
  build: { sourcemap: true },
});
