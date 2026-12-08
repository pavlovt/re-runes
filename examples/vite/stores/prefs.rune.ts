import { persisted } from '@re-runes/react/reactivity';

// Kept in localStorage, and followed from other tabs.
export const prefs = persisted('prefs', { theme: 'light', visits: 0 });
