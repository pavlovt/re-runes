// The Navigation API, where the browser has it: it tells of every change of the history entry, also
// of one that `pushState` or `replaceState` made, for which there is no event otherwise.

interface NavigationApi {
  currentEntry?: { key: string } | null;
  addEventListener(type: 'currententrychange', listener: () => void): void;
  removeEventListener(type: 'currententrychange', listener: () => void): void;
}

export const navigationApi = () => (globalThis as { navigation?: NavigationApi }).navigation;
