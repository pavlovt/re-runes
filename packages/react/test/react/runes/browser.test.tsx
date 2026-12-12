// Components that show values from the browser, with and without React Compiler.
import { act, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CalledClicks, Clicks, Columns, Layout, Theme, Width } from '../sources/browser';
import { click, listening } from '../sources/browser-store.rune';

// jsdom has no matchMedia: one that the tests control.
const media = { matches: new Map<string, boolean>(), listeners: new Set<() => void>() };
window.matchMedia = (query: string) =>
  ({
    get matches() {
      return media.matches.get(query) ?? false;
    },
    addEventListener: (_: string, fn: () => void) => void media.listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => void media.listeners.delete(fn),
  }) as unknown as MediaQueryList;

function setMedia(query: string, matches: boolean) {
  media.matches.set(query, matches);
  act(() => {
    for (const listener of [...media.listeners]) listener();
  });
}

const text = (id: string) => screen.getByTestId(id).textContent;

beforeEach(() => {
  media.matches.clear();
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 });
});

test('a shared MediaQuery, listened to only while shown', () => {
  const { unmount } = render(<Layout />);
  expect(text('layout')).toBe('narrow');
  expect(media.listeners.size).toBe(1);
  setMedia('(min-width: 600px)', true);
  expect(text('layout')).toBe('wide');
  setMedia('(min-width: 600px)', false);
  expect(text('layout')).toBe('narrow');
  unmount();
  expect(media.listeners.size).toBe(0);
});

test('a $derived of a MediaQuery', () => {
  render(<Columns />);
  expect(text('columns')).toBe('1 columns');
  setMedia('(min-width: 600px)', true);
  expect(text('columns')).toBe('2 columns');
});

test('a MediaQuery of a component', () => {
  const { unmount } = render(<Theme />);
  expect(text('theme')).toBe('light');
  setMedia('(prefers-color-scheme: dark)', true);
  expect(text('theme')).toBe('dark');
  unmount();
  expect(media.listeners.size).toBe(0);
});

test('innerWidth follows resize', () => {
  render(<Width />);
  expect(text('width')).toBe('width 1024');
  act(() => {
    window.innerWidth = 500;
    window.dispatchEvent(new Event('resize'));
  });
  expect(text('width')).toBe('width 500');
});

test('createSubscriber behind a getter of a shared object', () => {
  const { unmount } = render(<Clicks />);
  const before = Number.parseInt(text('clicks')!);
  expect(listening()).toBe(1);
  act(click);
  expect(text('clicks')).toBe(`${before + 1} clicks`);
  unmount();
  expect(listening()).toBe(0);
});

test('createSubscriber behind a function of a rune file', () => {
  const { unmount } = render(<CalledClicks />);
  const before = Number.parseInt(text('called')!);
  expect(listening()).toBe(1);
  act(click);
  expect(text('called')).toBe(`${before + 1} clicks`);
  unmount();
  expect(listening()).toBe(0);
});

test.each<[string, ReactElement, string, string]>([
  ['a MediaQuery', <Layout />, 'narrow', 'wide'],
  ['innerWidth', <Width />, 'width unknown', 'width 1024'],
])('%s hydrates with the fallback, then shows the real value', async (_, element, server, client) => {
  media.matches.set('(min-width: 600px)', true);
  const errors: unknown[] = [];
  vi.spyOn(console, 'error').mockImplementation((...args) => void errors.push(args));
  const container = document.createElement('div');
  container.innerHTML = renderToString(element);
  expect(container.textContent).toBe(server);
  document.body.append(container);
  let root: Root | undefined;
  await act(async () => {
    root = hydrateRoot(container, element, { onRecoverableError: (error) => void errors.push(error) });
  });
  expect(container.textContent).toBe(client);
  expect(errors).toEqual([]);
  await act(async () => root!.unmount());
  container.remove();
});

afterEach(() => vi.restoreAllMocks());
