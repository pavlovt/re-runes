import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import vueRunes from './vue-runes.mjs';

const core = (file) => fileURLToPath(new URL(`../../packages/core/dist/${file}`, import.meta.url));

// The runtime is read from the built core: run `npm run build` at the repository root first.
export default defineConfig({
  plugins: [vueRunes(), vue()],
  build: { minify: false },
  resolve: { alias: { '@re-runes/core/reactivity': core('reactivity.js'), '@re-runes/core': core('index.js') } },
});
