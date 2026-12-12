import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, test } from 'vitest';
import { CartCount, MemoParent, Unrelated } from './fixtures/shared';
import { cart, reset } from './fixtures/store';
import { renders } from './helpers';

beforeEach(() => {
  reset();
  for (const name of Object.keys(renders)) delete renders[name];
});

describe('shared module state', () => {
  test('re-renders the components that read it, and only those', () => {
    render(
      <>
        <CartCount />
        <Unrelated />
      </>,
    );
    act(() => void cart.items.push({ name: 'a' }));
    expect(screen.getByTestId('count').textContent?.trim()).toBe('1');
    expect(renders).toEqual({ CartCount: 2, Unrelated: 1 });
  });
});

describe('a memo child given part of the state', () => {
  test('updates when its part changes and not when another part does', () => {
    render(<MemoParent />);
    expect(renders.MemoChild).toBe(1);

    fireEvent.click(screen.getByText('a'));
    expect(screen.getByTestId('child').textContent).toBe('2');
    expect(renders.MemoChild).toBe(2);

    fireEvent.click(screen.getByText('b'));
    expect(screen.getByTestId('b').textContent).toBe('2');
    expect(renders.MemoChild).toBe(2);
  });
});
