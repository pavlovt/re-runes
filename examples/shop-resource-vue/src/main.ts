// The server comes first: the shop asks it as soon as it is made.
import './mock-server';
import { createApp } from 'vue';
import { hydration } from '@re-runes/vue';
import App from './App.vue';

createApp(App).use(hydration).mount('#app');
