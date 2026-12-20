// What useFactory hands back may be state, or a plain array or object that holds it.
import { act, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { proxy } from '@re-runes/core';
import { useFactory } from '@re-runes/react';

test('a [state, actions] tuple from useFactory re-renders on a change', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  function Tuple() {
    const [state, actions] = useFactory(() => {
      const s = proxy({ n: 0 });
      return [s, { inc: () => void s.n++ }] as const;
    });
    return (
      <button data-testid="tuple" onClick={actions.inc}>
        {state.n}
      </button>
    );
  }
  render(<Tuple />);
  expect(screen.getByTestId('tuple').textContent).toBe('0');
  await act(async () => screen.getByTestId('tuple').click());
  expect(screen.getByTestId('tuple').textContent).toBe('1');
  // The warning tells to use useFactory, which was used.
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

test('an array of state from useFactory re-renders for each item', async () => {
  const items = [proxy({ n: 0 }), proxy({ n: 10 })];
  function List() {
    const made = useFactory(() => items);
    return <p data-testid="list">{made.map((item) => item.n).join()}</p>;
  }
  render(<List />);
  await act(async () => void items[1]!.n++);
  expect(screen.getByTestId('list').textContent).toBe('0,11');
});

test('state that leads back to a cycle is still followed by every component that holds it', async () => {
  // A has state and a key that leads to B; B reaches state only through A.
  const shared = proxy({ n: 0 });
  const A: { b: unknown; c: typeof shared } = { b: null, c: shared };
  const B = { a: A };
  A.b = B;
  function First() {
    const a = useFactory(() => A);
    return <i data-testid="first">{a.c.n}</i>;
  }
  function Second() {
    const b = useFactory(() => B);
    return <u data-testid="second">{b.a.c.n}</u>;
  }
  render(<First />);
  render(<Second />);
  await act(async () => void shared.n++);
  expect(screen.getByTestId('first').textContent).toBe('1');
  expect(screen.getByTestId('second').textContent).toBe('1');
});
