// HTML from the server is taken over by the browser without a mismatch.
import { act, fireEvent, within } from '@testing-library/react';
import { Suspense, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToReadableStream, renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { isHydrating } from '@re-runes/core';
import { persisted } from '@re-runes/react/reactivity';
import { Local, OwnList, SharedList, reset as resetList } from './fixtures/classes';
import { Counter, Todos } from './fixtures/counter';
import { Doubles, ModuleList } from './fixtures/derived';
import { Effects, Ticker } from './fixtures/effects';
import { Accessors, Factory, List, Stats } from './fixtures/factories';
import { Suspender } from './fixtures/render-mode';
import { CartCount, MemoParent, UsesCounter } from './fixtures/shared';
import { cart, profile, reset } from './fixtures/store';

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

test('P0 #2 (2a): hydrating Suspense fallback and sibling keep isHydrating() intact when rune child suspends', async () => {
  localStorage.setItem('m30-hydrating-fallback', JSON.stringify('client-value'));
  const pref = persisted('m30-hydrating-fallback', 'server-fallback');
  const never = new Promise(() => {});
  const seenHydrating: boolean[] = [];

  function HydratingFallback() {
    seenHydrating.push(isHydrating());
    return <p data-testid="fb">{pref.current}</p>;
  }

  function PlainSibling() {
    seenHydrating.push(isHydrating());
    return <p data-testid="sib">{pref.current}</p>;
  }

  // 1. In SSR (renderToString), Suspender suspends before HydratingFallback and PlainSibling:
  // withRunes must not clear hydrating when Suspender throws SuspenseException.
  const ssrHtml = renderToString(
    <>
      <Suspense fallback={<HydratingFallback />}>
        <Suspender promise={never} />
      </Suspense>
      <PlainSibling />
    </>,
  );
  expect(ssrHtml).toContain('server-fallback');
  expect(seenHydrating).toEqual([true, true]);
  expect(isHydrating()).toBe(false);

  // 2. Hydrating SSR output with a rune sibling before Suspense keeps isHydrating()
  // true for PlainSibling during the hydration pass and reports zero mismatches.
  const element = (
    <>
      <CartCount />
      <Suspense fallback={<HydratingFallback />}>
        <Suspender promise={never} />
      </Suspense>
      <PlainSibling />
    </>
  );
  seenHydrating.length = 0;
  container = document.createElement('div');
  container.innerHTML = renderToString(element);
  expect(seenHydrating).toEqual([true, true]);
  seenHydrating.length = 0;
  document.body.append(container);

  await act(async () => {
    root = hydrateRoot(container, element, {
      onRecoverableError: (error) => void errors.push(error),
    });
  });

  expect(seenHydrating[0]).toBe(true);
  expect(container.querySelector('[data-testid="sib"]')?.textContent).toBe('server-fallback');
  expect(errors.filter((e) => !String(e).includes('does not support Suspense'))).toEqual([]);
  expect(isHydrating()).toBe(false);
  localStorage.clear();
});

test('P0 #2 (2d): renderToString leaves isHydrating() false and allows immediate shared-state writes', () => {
  const html = renderToString(<CartCount />);
  expect(html).toContain('1');
  expect(isHydrating()).toBe(false);
  expect(() => cart.items.push({ name: 'after-renderToString' })).not.toThrow();
});

test('P0 #2 (2d): renderToReadableStream (onShellReady) leaves isHydrating() false and allows immediate shared-state writes', async () => {
  const never = new Promise(() => {});
  const stream = await renderToReadableStream(
    <>
      <CartCount />
      <Suspense fallback={<p>wait</p>}>
        <Suspender promise={never} />
      </Suspense>
    </>,
    { onError() {} },
  );
  expect(isHydrating()).toBe(false);
  expect(() => cart.items.push({ name: 'after-onShellReady' })).not.toThrow();
  await stream.cancel();
});

test('jsdom SSR renderToString does not leak DEV session into later client mount', () => {
  const warnings: unknown[] = [];
  vi.spyOn(console, 'warn').mockImplementation((...args) => void warnings.push(args));
  function PlainReadsProfile() {
    return <p>{profile.name}</p>;
  }

  // 1. SSR renders Counter + PlainReadsProfile: must not create or record into a DEV session.
  expect(
    renderToString(
      <>
        <Counter />
        <PlainReadsProfile />
      </>,
    ),
  ).toContain('abc');
  expect(warnings).toEqual([]);

  // 2. An unrelated synchronous client mount (same turn, before microtasks) must not inherit
  // any SSR session or warn spuriously.
  container = document.createElement('div');
  document.body.append(container);
  const globals = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const prevAct = globals.IS_REACT_ACT_ENVIRONMENT;
  globals.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    root = createRoot(container);
    flushSync(() => {
      root!.render(<Counter />);
    });
  } finally {
    globals.IS_REACT_ACT_ENVIRONMENT = prevAct;
  }
  expect(warnings).toEqual([]);
});
