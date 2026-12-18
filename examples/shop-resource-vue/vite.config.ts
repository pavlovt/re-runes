import vue from '@vitejs/plugin-vue';
import reRunes from '@re-runes/vue/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // re-runes first: the Vue compiler must see what it writes.
  plugins: [reRunes(), vue()],
  build: { sourcemap: true },
});
