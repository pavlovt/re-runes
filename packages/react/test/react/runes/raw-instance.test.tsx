// An instance in a `$state.raw` field keeps its identity, so what React Compiler computes from it
// would not be computed again when it changes. In render, a component sees a view of it that does.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { shop } from '../sources/raw-instance.rune';
import { DeepHeader, FlatHeader, PropHeader, RawHeader } from '../sources/raw-instance';
import { List } from '../sources/raw-resource';
import * as rune from '../sources/raw-resource.rune';

test('a field of a raw-held instance read in a ternary with a handler that holds the instance', () => {
  render(<RawHeader />);
  fireEvent.click(screen.getByTestId('raw-in'));
  expect(shop.session.user?.name).toBe('Ann');
  expect(screen.queryByTestId('raw')?.textContent).toBe('Ann');
  fireEvent.click(screen.getByTestId('raw-out'));
  expect(screen.queryByTestId('raw')).toBeNull();
});

test('the same with the instance in a $state field', () => {
  render(<DeepHeader />);
  fireEvent.click(screen.getByTestId('deep-in'));
  expect(screen.queryByTestId('deep')?.textContent).toBe('Ann');
});

test('a raw-held instance passed as a prop to a child', () => {
  shop.session.signOut();
  render(<PropHeader />);
  act(() => shop.session.signIn());
  expect(screen.getByTestId('prop').textContent).toBe('Ann');
});

test('the same without a ternary', () => {
  shop.session.signOut();
  render(<FlatHeader />);
  fireEvent.click(screen.getByTestId('flat-in'));
  expect(screen.getByTestId('flat').textContent).toBe('Ann');
});

test('a resource in a raw field, with a handler that holds it', async () => {
  render(<List />);
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  expect(screen.getByTestId('n').textContent).toBe('loading');
  await act(async () => rune.answer(['a', 'b']));
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  expect(screen.getByTestId('n').textContent).toBe('2');
});
