import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Accessors, Factory, InHandler, InRender, List, Stats } from './fixtures/factories';
import { cart, reset } from './fixtures/store';
import { ErrorBoundary, renders } from './helpers';

beforeEach(() => {
  reset();
  delete renders.a;
  delete renders.b;
});

const text = (id: string) => screen.getByTestId(id).textContent;
const button = (name: RegExp) => screen.getByRole('button', { name });

describe('a module object with getters', () => {
  test('stays current, also in a memo child', () => {
    render(<Stats onRead={() => {}} />);
    act(() => void cart.items.push({ name: 'a' }));
    expect([text('size'), text('size-child')]).toEqual(['1', '1']);
  });

  test('gives handlers live values', () => {
    const seen: number[] = [];
    render(<Stats onRead={(size) => seen.push(size)} />);
    fireEvent.click(button(/add/));
    fireEvent.click(button(/add/));
    expect(seen).toEqual([1, 2]);
  });
});

test('accessors read and write local state', () => {
  render(<Accessors />);
  fireEvent.click(button(/count/));
  fireEvent.click(button(/count/));
  expect(button(/count/).textContent).toBe('count 3');
});

describe('useFactory', () => {
  test('keeps one instance per component', () => {
    const methods = new Set<unknown>();
    render(
      <StrictMode>
        <Factory name="a" onCreate={(m) => methods.add(m)} />
        <Factory name="b" onCreate={() => {}} />
      </StrictMode>,
    );
    const before = renders.b;
    fireEvent.click(button(/^a/));
    fireEvent.click(button(/^a/));
    expect(button(/^a/).textContent).toBe('a 2');
    expect(button(/^b/).textContent).toBe('b 0');
    expect(renders.b).toBe(before);
    expect(methods.size).toBe(1);
  });

  test('follows changes inside state that the factory returns', () => {
    render(<List />);
    fireEvent.click(button(/list/));
    fireEvent.click(button(/list/));
    expect(button(/list/).textContent).toBe('list 2');
  });
});

describe('a factory called without useFactory', () => {
  test('fails in render', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const seen: Error[] = [];
    render(
      <ErrorBoundary fallback={<p data-testid="failed">failed</p>}>
        <InRender />
      </ErrorBoundary>,
      { onCaughtError: (error) => seen.push(error as Error) },
    );
    expect(text('failed')).toBe('failed');
    expect(seen[0]!.message).toContain('Use useFactory(createCounter)');
    errors.mockRestore();
  });

  test('works in an event handler', () => {
    render(<InHandler />);
    fireEvent.click(button(/idle/));
    expect(button(/created/).textContent).toBe('created 0');
  });
});
