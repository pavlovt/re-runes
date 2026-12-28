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

test('state from a tuple can be written in a handler, and renders once for it', async () => {
  let renders = 0;
  function Writes() {
    const [state] = useFactory(() => [proxy({ n: 0 })] as const);
    renders++;
    return (
      <button data-testid="write" onClick={() => void state.n++}>
        {state.n}
      </button>
    );
  }
  render(<Writes />);
  const before = renders;
  await act(async () => screen.getByTestId('write').click());
  expect(screen.getByTestId('write').textContent).toBe('1');
  expect(renders - before).toBe(1);
});

test('the items of an array from useFactory can be written in a handler, and the array changed', async () => {
  const failures: unknown[] = [];
  function List() {
    const list = useFactory(() => [proxy({ n: 0 })]);
    return (
      <button
        data-testid="item"
        onClick={() => {
          try {
            list[0]!.n++;
            list.push(proxy({ n: 10 }));
          } catch (error) {
            failures.push(error);
          }
        }}
      >
        {list[0]!.n}
      </button>
    );
  }
  render(<List />);
  await act(async () => screen.getByTestId('item').click());
  expect(failures).toEqual([]);
  expect(screen.getByTestId('item').textContent).toBe('1');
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

// The state is this component's own, so a component without runes may write it while it renders.
test('a component without runes can write the state its own factory made while it renders', () => {
  function Own() {
    const made = useFactory(() => proxy({ n: 0 }));
    if (made.n === 0) made.n = 1;
    return <p data-testid="own">{made.n}</p>;
  }
  render(<Own />);
  expect(screen.getByTestId('own').textContent).toBe('1');
});
