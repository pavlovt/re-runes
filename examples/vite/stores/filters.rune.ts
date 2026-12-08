import { searchParam } from '@re-runes/react/reactivity';

// Kept in the URL: `?page=2&sort=date`. Back and Forward move between pages.
export const page = searchParam('page', { default: 1, parse: Number, history: 'push' });
export const sort = searchParam('sort', { default: 'name' });
