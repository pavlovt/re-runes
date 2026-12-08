import { persisted } from '@re-runes/react/reactivity';

export const prefs = persisted('prefs', { theme: 'light', size: 1 });
