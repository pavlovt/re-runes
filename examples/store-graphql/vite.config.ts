import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import reRunes from '@re-runes/react/vite';
import { defineConfig } from 'vite';

// The API runs beside Vite (`npm run api`). The browser knows one origin only, so its cookies work.
const proxy = { '/api': process.env.STORE_API ?? 'http://localhost:4610' };

export default defineConfig({
  // re-runes first: React Compiler must see what it writes.
  plugins: [reRunes(), react(), babel({ presets: [reactCompilerPreset()] })],
  server: { proxy },
  preview: { proxy },
});
