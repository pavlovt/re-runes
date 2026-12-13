import { cleanup, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { afterEach, beforeEach, expect, inject, test } from 'vitest';
import { cart, resetCart } from '../sources/handles-measure-store.rune';
import * as mod from '../sources/handles-measure';

const { CartDerivedObj, CartView, DiscountView, counts, resetCounts } = mod;

beforeEach(() => {
  resetCart();
  resetCounts();
});

afterEach(() => {
  cleanup();
});

test('#11: interleaved cart.discount++ and unrelated tick re-renders do not bust downstream React Compiler scopes', () => {
  const compiled = (mod as { __reactCompiler?: string[] }).__reactCompiler;
  if (inject('compiler')) {
    expect(compiled).toContain('CartView$');
    expect(compiled).toContain('CartDerivedObj$');
  }

  let setTick!: (n: number) => void;
  function App() {
    const [tick, set] = useState(0);
    setTick = set;
    return (
      <>
        <DiscountView />
        <CartView tick={tick} />
        <CartDerivedObj tick={tick} />
      </>
    );
  }

  render(<App />);
  expect(counts.cartView).toBe(1);
  expect(counts.memoItems).toBe(1);
  expect(counts.plainItems).toBe(1);
  expect(counts.summarize).toBe(1);
  expect(counts.summarizeObj).toBe(1);
  expect(counts.memoSummary).toBe(1);

  for (let i = 1; i <= 50; i++) {
    flushSync(() => {
      cart.discount++;
      setTick(i);
    });
  }

  expect(screen.getByTestId('discount').textContent).toBe('50');
  expect(screen.getByTestId('tick').textContent).toBe('50');
  expect(screen.getByTestId('tick-obj').textContent).toBe('50');
  expect(counts.cartView).toBe(51);
  expect(counts.memoItems).toBe(1);
  if (inject('compiler')) {
    expect(counts.plainItems).toBe(1);
    expect(counts.summarize).toBe(1);
    expect(counts.summarizeObj).toBe(1);
    expect(counts.memoSummary).toBe(1);
  }
});
