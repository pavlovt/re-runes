import vue from '@vitejs/plugin-vue';
import reRunes from '@re-runes/vue/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // re-runes first: the Vue compiler must see what it writes.
  plugins: [reRunes(), vue()],
  // One copy of Vue for the app and for the linked packages, whose own lookup finds the root's.
  resolve: { dedupe: ['vue'] },
  build: { sourcemap: true },
});
