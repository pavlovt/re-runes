'use client';

import { $state } from '@re-runes/react';
import { MediaQuery } from '@re-runes/react/reactivity';
import { innerWidth, online } from '@re-runes/react/reactivity/window';
import { wide } from '@/stores/browser.rune';

// Values from the browser: shared, a component's own, and the window's.
export function Browser() {
  const dark = $state(new MediaQuery('(prefers-color-scheme: dark)'));
  return (
    <ul>
      <li data-testid="layout">{wide.current ? 'wide' : 'narrow'}</li>
      <li data-testid="theme">{dark.current ? 'dark' : 'light'}</li>
      <li data-testid="width">width {innerWidth.current ?? 'unknown'}</li>
      <li data-testid="online">{online.current === false ? 'offline' : 'online'}</li>
    </ul>
  );
}
