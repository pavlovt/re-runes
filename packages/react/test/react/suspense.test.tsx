// Render mode and hydration survive sibling Suspense and ErrorBoundary throws.
import { act, render, screen } from '@testing-library/react';
import { Suspense, useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Wrap, Suspender, Thrower } from './fixtures/render-mode';
import { cart, reset } from './fixtures/store';
import { ErrorBoundary } from './helpers';

beforeEach(() => {
  reset();
  cart.items.push({ name: 'one' });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('P0 #2 (2a): sibling suspending or throwing preserves render mode', () => {
  test('Suspense fallback and sibling after Suspense still receive frozen snapshots when rune child suspends', async () => {
    const snapshots: Record<string, boolean> = {};
    const never = new Promise(() => {});

    function PlainFallback() {
      snapshots.fallback = Object.isFrozen(cart.items[0]);
      return <p data-testid="fallback">{cart.items[0]?.name}</p>;
    }

    function PlainSibling() {
      snapshots.sibling = Object.isFrozen(cart.items[0]);
      return <p data-testid="sibling">{cart.items[0]?.name}</p>;
    }

    await act(
      async () =>
        void render(
          <>
            <Suspense fallback={<PlainFallback />}>
              <Suspender promise={never} />
            </Suspense>
            <PlainSibling />
          </>,
        ),
    );

    expect(screen.getByTestId('fallback').textContent).toBe('one');
    expect(screen.getByTestId('sibling').textContent).toBe('one');
    expect(snapshots).toEqual({ fallback: true, sibling: true });
  });

  test('ErrorBoundary fallback and sibling after ErrorBoundary still receive frozen snapshots when rune child throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const snapshots: Record<string, boolean> = {};

    function PlainFallback() {
      snapshots.fallback = Object.isFrozen(cart.items[0]);
      return <p data-testid="err-fallback">{cart.items[0]?.name}</p>;
    }

    function PlainSibling() {
      snapshots.sibling = Object.isFrozen(cart.items[0]);
      return <p data-testid="err-sibling">{cart.items[0]?.name}</p>;
    }

    render(
      <>
        <ErrorBoundary fallback={<PlainFallback />}>
          <Thrower fail />
        </ErrorBoundary>
        <PlainSibling />
      </>,
    );

    expect(screen.getByTestId('err-fallback').textContent).toBe('one');
    expect(screen.getByTestId('err-sibling').textContent).toBe('one');
    expect(snapshots).toEqual({ fallback: true, sibling: true });
  });

  test('ErrorBoundary fallback layout effect can write shared state after plain child inside rune parent throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    function PlainThrow(): never {
      throw new Error('plain');
    }

    function FallbackWriter() {
      useLayoutEffect(() => {
        cart.items.push({ name: 'recovered' });
      }, []);
      return <p>recovered</p>;
    }

    render(
      <ErrorBoundary fallback={<FallbackWriter />}>
        <Wrap>
          <PlainThrow />
        </Wrap>
      </ErrorBoundary>,
    );

    expect(cart.items.map((i) => i.name)).toEqual(['one', 'recovered']);
  });
});
