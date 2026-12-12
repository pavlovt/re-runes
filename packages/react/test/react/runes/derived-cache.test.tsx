// A $derived in a component is computed again only when what it uses changes,
// with or without React Compiler.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { computing, Totals } from '../sources/derived-cache';

test('a render for another reason does not compute a $derived again', () => {
  const { rerender } = render(<Totals factor={1} title="sum" />);
  expect(screen.getByTestId('label').textContent).toBe('sum: 6');
  const before = { ...computing };

  fireEvent.click(screen.getByRole('button', { name: /tick/ }));
  rerender(<Totals factor={1} title="sum" />);
  expect(screen.getByRole('button', { name: /tick/ }).textContent).toBe('tick 1');
  expect(computing).toEqual(before);

  fireEvent.click(screen.getByRole('button', { name: 'add' }));
  expect(screen.getByTestId('label').textContent).toBe('sum: 10');
  rerender(<Totals factor={2} title="sum" />);
  expect(screen.getByTestId('label').textContent).toBe('sum: 20');
  rerender(<Totals factor={2} title="total" />);
  expect(screen.getByTestId('label').textContent).toBe('total: 20');
  expect(computing.total - before.total).toBe(2);
});
