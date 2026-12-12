// HTML from the server is taken over by the browser without a mismatch.
import { act, fireEvent, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Local, OwnList, SharedList, reset as resetList } from './fixtures/classes';
import { Counter, Todos } from './fixtures/counter';
import { Doubles, ModuleList } from './fixtures/derived';
import { Effects, Ticker } from './fixtures/effects';
import { Accessors, Factory, List, Stats } from './fixtures/factories';
import { CartCount, MemoParent, UsesCounter } from './fixtures/shared';
import { cart, reset } from './fixtures/store';

const nothing = () => {};
let root: Root | undefined;
let container: HTMLElement;
let errors: unknown[];

beforeEach(() => {
  reset();
  resetList();
  cart.items.push({ name: 'a' });
  errors = [];
  // Some mismatches are only logged.
  vi.spyOn(console, 'error').mockImplementation((...args) => void errors.push(args));
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
  vi.restoreAllMocks();
});

async function hydrate(element: ReactElement) {
  container = document.createElement('div');
  container.innerHTML = renderToString(element);
  document.body.append(container);
  await act(async () => {
    root = hydrateRoot(container, element, {
      onRecoverableError: (error) => void errors.push(error),
    });
  });
}

// What to render, the button to press afterwards, and what the page then shows.
test.each<[string, ReactElement, RegExp | null, string]>([
  ['local $state', <Counter />, /0 \/ 0/, '1 / 2'],
  ['a deep proxy', <Todos />, /add/, 'a,b'],
  ['module state', <CartCount />, null, '1'],
  ['a memo child', <MemoParent />, /^a$/, '2'],
  ['a hook with runes', <UsesCounter />, /shared/, '1 0'],
  ['a $derived from module state', <Doubles label={1} />, null, '1 2'],
  ['a module $derived', <ModuleList />, null, 'a'],
  ['a shared instance', <SharedList />, /add/, 'c-'],
  ['an own instance', <Local name="own" />, /own-/, 'own+ 1'],
  ['own instances', <OwnList />, /more/, 'z-'],
  ['an object with getters', <Stats onRead={nothing} />, /add/, '2'],
  ['accessors', <Accessors />, /count 1/, 'count 2'],
  ['a factory', <Factory name="f" onCreate={nothing} />, /^f/, 'f 1'],
  ['a factory returning an array', <List />, /list/, 'list 1'],
  ['effects', <Effects label="x" log={nothing} />, /inc/, '1'],
  ['$effect.root in a factory', <Ticker log={nothing} />, /ticks/, 'ticks 1'],
])('%s', async (_, element, press, shows) => {
  await hydrate(element);
  expect(errors).toEqual([]);
  if (press) {
    await act(async () => void fireEvent.click(within(container).getByRole('button', { name: press })));
  }
  expect(container.textContent).toContain(shows);
  expect(errors).toEqual([]);
});
