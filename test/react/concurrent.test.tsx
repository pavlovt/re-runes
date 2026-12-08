// StrictMode, transitions and Suspense: nothing lost, nothing leaked.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, Suspense, startTransition } from 'react';
import { beforeEach, describe, expect, test } from 'vitest';
import { proxyVersion } from '../../src/core/proxy';
import { Counter, Todos } from './fixtures/counter';
import { Suspender } from './fixtures/render-mode';
import { CartCount, UsesCounter } from './fixtures/shared';
import { cart, count, reset } from './fixtures/store';

beforeEach(reset);

// Hand-written components follow all of the cart; compiled ones only its `items`,
// the one key they read.
const readers = () => proxyVersion(cart)!.subs.size + proxyVersion(cart.items)!.subs.size;
const text = (id: string) => screen.getByTestId(id).textContent?.trim();

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

describe('StrictMode', () => {
  test('local state changes once per event', () => {
    render(
      <StrictMode>
        <Counter />
        <Todos />
      </StrictMode>,
    );
    const counter = screen.getByText('0 / 0');
    fireEvent.click(counter);
    expect(counter.textContent).toBe('1 / 2');
    fireEvent.click(screen.getByText('add'));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  test('leaves one subscription per reader and none after unmount', () => {
    const { rerender, unmount } = render(
      <StrictMode>
        <CartCount />
        <UsesCounter />
      </StrictMode>,
    );
    expect([readers(), count.subs.size]).toEqual([1, 1]);
    rerender(
      <StrictMode>
        <CartCount />
        <UsesCounter />
        <CartCount />
      </StrictMode>,
    );
    expect(readers()).toBe(2);
    unmount();
    expect([readers(), count.subs.size]).toEqual([0, 0]);
  });
});

describe('transitions and Suspense', () => {
  test('a write inside startTransition re-renders', () => {
    render(<CartCount />);
    act(() => startTransition(() => void cart.items.push({ name: 't' })));
    expect(text('count')).toBe('1');
    expect(readers()).toBe(1);
  });

  test('suspending on mount subscribes nothing until the component commits', async () => {
    const { promise, resolve } = deferred();
    await act(
      async () =>
        void render(
          <Suspense fallback={<p>waiting</p>}>
            <Suspender promise={promise} />
          </Suspense>,
        ),
    );
    expect(screen.getByText('waiting')).toBeTruthy();
    expect(readers()).toBe(0);

    await act(async () => resolve());
    expect(readers()).toBe(1);
    act(() => void cart.items.push({ name: 'a' }));
    expect(text('suspender')).toBe('1');
  });

  test('suspending on update keeps the subscription and catches up', async () => {
    const { promise, resolve } = deferred();
    const view = (waitFor?: Promise<void>) => (
      <Suspense fallback={<p>waiting</p>}>
        <Suspender promise={waitFor} />
      </Suspense>
    );
    const { rerender } = render(view());
    await act(async () => rerender(view(promise)));
    expect(screen.getByText('waiting')).toBeTruthy();
    expect(readers()).toBe(1);

    act(() => void cart.items.push({ name: 'a' }));
    await act(async () => resolve());
    expect(text('suspender')).toBe('1');
    expect(readers()).toBe(1);
  });
});
