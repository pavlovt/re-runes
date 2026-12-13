// Spike scenarios for knowing when rendering has ended. S1 and S2 are in
// local-state.test.tsx.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, Suspense, startTransition, use, useLayoutEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { proxyVersion } from '@re-runes/core';
import { createContextStore, useFactory } from '@re-runes/react';
import {
  Bailout,
  FlushInHandler,
  RenderPropParent,
  Slow,
  Suspender,
  Thrower,
  UnmountLayoutParent,
  Wrap,
} from './fixtures/render-mode';
import { CartCount, UsesCounter } from './fixtures/shared';
import { cart, count, reset } from './fixtures/store';
import { ErrorBoundary } from './helpers';

beforeEach(reset);

// Hand-written components follow all of the cart; compiled ones only its `items`,
// the one key they read.
const readers = () => proxyVersion(cart)!.subs.size + proxyVersion(cart.items)!.subs.size;

/** No runes. Mutates state in a layout effect, as any component may. */
function Writer() {
  useLayoutEffect(() => {
    cart.items.push({ name: 'written' });
  }, []);
  return <p>fallback</p>;
}

const [, useMissingStore] = createContextStore(() => ({ n: 0 }));

function BadFactory() {
  useFactory(() => {
    throw new Error('factory failed');
  });
  return null;
}

function BadStoreUser() {
  useMissingStore();
  return null;
}

describe('render mode', () => {
  test('S3: a render prop run by a plain component stays up to date', () => {
    cart.items.push({ name: 'one' });
    const frozen: boolean[] = [];
    render(<RenderPropParent onItem={(item) => frozen.push(Object.isFrozen(item))} />);
    expect(frozen).toEqual([true]);

    fireEvent.click(screen.getByText('list 0'));
    // Passive dispatcher tracking keeps snapshots active even when the plain
    // function component re-renders on its own, so Row still gets the same
    // frozen snapshot and memo skips re-rendering it.
    expect(frozen).toEqual([true]);

    act(() => void (cart.items[0]!.name = 'two'));
    expect(screen.getByTestId('row').textContent).toBe('two');
    expect(frozen).toEqual([true, true]);
  });

  test('S4: a fallback can mutate state after a component suspends', () => {
    render(
      <Suspense fallback={<Writer />}>
        <Suspender promise={new Promise(() => {})} />
      </Suspense>,
    );
    expect(cart.items.map((item) => item.name)).toContain('written');
  });

  test('S5: an error fallback can mutate state after a component throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary fallback={<Writer />}>
        <Thrower fail />
      </ErrorBoundary>,
    );
    expect(cart.items.map((item) => item.name)).toEqual(['written']);
    vi.restoreAllMocks();
  });

  test('an error fallback can mutate state after useFactory throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary fallback={<Writer />}>
        <BadFactory />
      </ErrorBoundary>,
    );
    expect(cart.items.map((item) => item.name)).toEqual(['written']);
    vi.restoreAllMocks();
  });

  test('an error fallback can mutate state after useStore throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary fallback={<Writer />}>
        <BadStoreUser />
      </ErrorBoundary>,
    );
    expect(cart.items.map((item) => item.name)).toEqual(['written']);
    vi.restoreAllMocks();
  });

  test('S6: StrictMode renders twice and one click adds one item', () => {
    render(
      <StrictMode>
        <FlushInHandler />
      </StrictMode>,
    );
    const button = screen.getByRole('button');
    fireEvent.click(button);
    expect(button.textContent).toBe('1 1');
  });

  test('S7: a write between time slices does not tear', async () => {
    const globals = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const previous = globals.IS_REACT_ACT_ENVIRONMENT;
    globals.IS_REACT_ACT_ENVIRONMENT = false;
    const log: string[] = [];
    const commits: string[] = [];
    const container = document.createElement('div');
    function Probe() {
      useLayoutEffect(() => void commits.push(container.textContent!));
      return null;
    }
    const root = createRoot(container);
    let scheduled = false;
    // Due while A is still busy, so it runs when React yields, before B.
    const write = () => {
      if (scheduled) return;
      scheduled = true;
      setTimeout(() => {
        log.push('write');
        count.set(2);
      });
    };
    try {
      startTransition(() =>
        root.render(
          <>
            <Slow name="A" log={log} during={write} />
            <Slow name="B" log={log} />
            <Probe />
          </>,
        ),
      );
      await vi.waitFor(() => expect(commits.length).toBeGreaterThan(0));
      // The write landed between the two renders, yet no commit showed both values.
      expect(log.slice(0, 3)).toEqual(['A:0', 'write', 'B:2']);
      expect(commits[0]!.trim()).toBe('A:2 B:2');
    } finally {
      root.unmount();
      globals.IS_REACT_ACT_ENVIRONMENT = previous;
    }
  });

  test('S8: a handler can mutate state after flushSync', () => {
    render(<FlushInHandler />);
    const button = screen.getByRole('button');
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button.textContent).toBe('2 2');
  });

  test('S9: a custom hook has its own scope next to the component', () => {
    const { unmount } = render(<UsesCounter />);
    fireEvent.click(screen.getByText('shared'));
    fireEvent.click(screen.getByText('local'));
    fireEvent.click(screen.getByText('shared'));
    expect(screen.getByTestId('pair').textContent).toBe('2 1');
    expect(count.subs.size).toBe(1);
    unmount();
    expect(count.subs.size).toBe(0);
  });

  test('S10: re-rendering for other reasons keeps the subscription', () => {
    const { rerender } = render(<CartCount label={0} />);
    for (let i = 1; i <= 5; i++) rerender(<CartCount label={i} />);
    expect(readers()).toBe(1);
    act(() => void cart.items.push({ name: 'a' }));
    expect(screen.getByTestId('count').textContent).toBe('1 5');
  });

  test.each([true, false])('S11: a component that throws (on mount: %s) leaves nothing subscribed', (onMount) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const view = (fail: boolean) => (
      <ErrorBoundary fallback={<p>failed</p>}>
        <Thrower fail={fail} />
      </ErrorBoundary>
    );
    cart.items.length = 0;
    const { rerender } = render(view(onMount));
    if (!onMount) {
      expect(readers()).toBe(1);
      rerender(view(true));
    }
    expect(screen.getByText('failed')).toBeTruthy();
    expect(readers()).toBe(0);
    vi.restoreAllMocks();
  });

  test('P0 #2 (2b): plain child useLayoutEffect cleanup unmounting via flushSync reads live state and writes shared state', () => {
    const frozen: boolean[] = [];
    render(<UnmountLayoutParent onCleanup={(isFrozen) => frozen.push(isFrozen)} />);
    fireEvent.click(screen.getByRole('button', { name: 'hide' }));
    expect(frozen).toEqual([false]);
    expect(cart.items.map((item) => item.name)).toEqual(['plain-cleanup']);
  });
});

// Render mode ends as soon as React leaves component rendering (no microtask delay).
describe('render mode ends outside component render', () => {
  const errors: unknown[] = [];
  function TryWriter() {
    useLayoutEffect(() => {
      try {
        cart.items.push({ name: 'written' });
      } catch (error) {
        errors.push(error);
      }
    }, []);
    return <p>fallback</p>;
  }
  const never = new Promise(() => {});
  function PlainSuspend(): ReactNode {
    use(never);
    return null;
  }
  function PlainThrow(): ReactNode {
    throw new Error('plain');
  }

  beforeEach(() => {
    errors.length = 0;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    return () => vi.restoreAllMocks();
  });

  test.each([
    [
      'suspends',
      <Suspense fallback={<TryWriter />}>
        <Wrap>
          <PlainSuspend />
        </Wrap>
      </Suspense>,
    ],
    [
      'throws',
      <ErrorBoundary fallback={<TryWriter />}>
        <Wrap>
          <PlainThrow />
        </Wrap>
      </ErrorBoundary>,
    ],
  ])('a plain child that %s: the fallback writes immediately without a snapshot error', (_, tree) => {
    render(tree);
    expect(errors).toEqual([]);
    expect(cart.items.map((item) => item.name)).toContain('written');
  });

  test('a render that bails out inside flushSync allows immediate writes', () => {
    const seen: unknown[] = [];
    render(<Bailout onError={(error) => seen.push(error)} />);
    fireEvent.click(screen.getByRole('button'));
    expect(seen).toEqual([]);
    expect(screen.getByRole('button').textContent).toBe('0 1');
  });
});
