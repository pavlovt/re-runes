import { searchParam } from '@re-runes/react/reactivity';

export const page = searchParam('page', { default: 1, parse: Number });
export const sort = searchParam('sort', { default: 'name' });
