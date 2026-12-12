import { createApp } from 'vue';
import { hydration } from '@re-runes/vue';
import App from './App.vue';

createApp(App).use(hydration).mount('#app');
