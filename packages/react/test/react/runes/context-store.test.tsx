// createContextStore: one store for each provider.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Add, Count, List, Theme, Total } from '../sources/context-store';
import {
  BasketProvider,
  CounterProvider,
  log,
  SettingsProvider,
} from '../sources/context-store.rune';
import { ErrorBoundary } from '../helpers';

beforeEach(() => void log.splice(0));
afterEach(() => vi.restoreAllMocks());

const shop = (initial: string[], id: string) => (
  <section data-testid={id}>
    <BasketProvider initial={initial}>
      <Total />
      <List />
      <Add item="fig" />
    </BasketProvider>
  </section>
);

test('every user of a provider sees its store, and each provider has its own', () => {
  render(
    <>
      {shop(['apple'], 'one')}
      {shop([], 'two')}
    </>,
  );
  const one = within(screen.getByTestId('one'));
  const two = within(screen.getByTestId('two'));
  fireEvent.click(one.getByRole('button'));
  expect(one.getByTestId('total').textContent).toBe('2');
  expect(one.getByTestId('list').textContent).toBe('apple,fig');
  expect(two.getByTestId('total').textContent).toBe('0');
});

test('the effects of the factory belong to the provider', () => {
  const { unmount } = render(<StrictMode>{shop(['apple'], 'one')}</StrictMode>);
  expect(log.splice(0)).toEqual(['basket of 1', 'stopped', 'basket of 1']);
  fireEvent.click(screen.getByRole('button'));
  expect(log.splice(0)).toEqual(['stopped', 'basket of 2']);
  unmount();
  expect(log).toEqual(['stopped']);
});

test('a class instance, and state returned as it is', () => {
  render(
    <CounterProvider>
      <SettingsProvider initial="light">
        <Count />
        <Count />
        <Theme />
      </SettingsProvider>
    </CounterProvider>,
  );
  const [first, second] = screen.getAllByRole('button', { name: /count/ });
  fireEvent.click(first!);
  expect(second!.textContent).toBe('count 1');
  fireEvent.click(screen.getByRole('button', { name: 'light' }));
  expect(screen.getByRole('button', { name: 'dark' })).toBeDefined();
});

test('each render on the server starts from its own values', () => {
  expect(renderToString(shop(['apple'], 'a'))).toContain('>apple<');
  expect(renderToString(shop(['pear'], 'b'))).toContain('>pear<');
});

test('using a store without its provider says what is missing', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const seen: string[] = [];
  render(
    <ErrorBoundary fallback={<p>failed</p>}>
      <Total />
    </ErrorBoundary>,
    { onCaughtError: (error) => void seen.push((error as Error).message) },
  );
  expect(seen[0]).toContain('render its Provider above');
});
