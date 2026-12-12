import { $derived, $state } from '@re-runes/react';
import { MediaQuery } from '@re-runes/react/reactivity';
import { innerWidth } from '@re-runes/react/reactivity/window';
import { clickCount, counter, wide } from './browser-store.rune';

export function Layout() {
  return <p data-testid="layout">{wide.current ? 'wide' : 'narrow'}</p>;
}

export function Columns() {
  const columns = $derived(wide.current ? 2 : 1);
  return <p data-testid="columns">{columns} columns</p>;
}

export function Theme() {
  const dark = $state(new MediaQuery('(prefers-color-scheme: dark)'));
  return <p data-testid="theme">{dark.current ? 'dark' : 'light'}</p>;
}

export function Width() {
  return <p data-testid="width">width {innerWidth.current ?? 'unknown'}</p>;
}

export function Clicks() {
  return <p data-testid="clicks">{counter.clicks} clicks</p>;
}

export function CalledClicks() {
  return <p data-testid="called">{clickCount()} clicks</p>;
}
