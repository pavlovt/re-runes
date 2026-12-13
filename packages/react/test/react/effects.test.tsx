// $effect and $effect.pre in components.
import { fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Clamp, Effects, Loop, Order, PreLoop, PreUnmountParent, Ticker, createTicker } from './fixtures/effects';
import { cart, reset } from './fixtures/store';
import { ErrorBoundary } from './helpers';

let lines: string[] = [];
const log = (line: string) => void lines.push(line);
const taken = () => lines.splice(0);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
let errors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  reset();
  lines = [];
  errors = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => errors.mockRestore());

function mount(label = 'a') {
  const view = (next: string) => (
    <StrictMode>
      <Effects label={next} log={log} />
    </StrictMode>
  );
  const { rerender, unmount } = render(view(label));
  return { unmount, setLabel: (next: string) => rerender(view(next)) };
}

describe('$effect', () => {
  test('runs after mount, as React effects do in StrictMode', () => {
    mount();
    expect(taken()).toEqual(['run a 0 dom=0', 'hidden 0', 'cleanup', 'run a 0 dom=0', 'hidden 0']);
  });

  test('runs again after the screen has the new value', () => {
    mount();
    taken();
    click('inc');
    expect(taken()).toEqual(['cleanup', 'run a 1 dom=1']);
  });

  test('depends only on what its last run read', () => {
    mount();
    click('toggle');
    taken();
    click('inc');
    expect(taken()).toEqual([]);
  });

  test('hears of state that only it reads', () => {
    mount();
    taken();
    click('hide');
    expect(taken()).toEqual(['hidden 1']);
  });

  test('runs again when a prop it uses changes, and not otherwise', () => {
    const { setLabel } = mount();
    taken();
    setLabel('a');
    expect(taken()).toEqual([]);
    setLabel('b');
    expect(taken()).toEqual(['cleanup', 'run b 0 dom=0']);
  });

  test('is cleaned up on unmount', () => {
    const { unmount } = mount();
    taken();
    unmount();
    expect(taken()).toEqual(['cleanup']);
  });

  test('may write state, settling', () => {
    render(<Clamp />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button').textContent).toBe('count 3');
    expect(errors).not.toHaveBeenCalled();
  });
});

test('$effect.pre runs before effects', () => {
  render(<Order log={log} />);
  expect(taken()).toEqual(['pre', 'effect']);
});

describe('an effect that keeps changing what it reads', () => {
  test.each([
    ['$effect', Loop],
    ['$effect.pre', PreLoop],
  ])('is stopped: %s', (_, Component) => {
    const caught: Error[] = [];
    render(
      <ErrorBoundary fallback={<p>failed</p>}>
        <Component log={log} />
      </ErrorBoundary>,
      { onCaughtError: (error) => caught.push(error as Error) },
    );
    expect(screen.getByText('failed')).toBeTruthy();
    expect(caught[0]!.message).toContain('keeps re-running');
    const runs = lines.length;
    expect(runs).toBeLessThan(40);
    expect(lines.length).toBe(runs);
  });

  test('new effects still run after a loop error', () => {
    render(
      <ErrorBoundary fallback={<p>failed</p>}>
        <Loop log={log} />
      </ErrorBoundary>,
    );
    taken();
    render(<Clamp />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button').textContent).toBe('count 3');
  });
});

describe('an effect in a factory called with useFactory', () => {
  test('starts after mount and stops on unmount', () => {
    const { unmount } = render(<Ticker log={log} />);
    expect(taken()).toEqual(['start 0']);
    unmount();
    expect(taken()).toEqual(['stop']);
  });

  test('is running once in StrictMode', () => {
    render(
      <StrictMode>
        <Ticker log={log} />
      </StrictMode>,
    );
    expect(taken()).toEqual(['start 0', 'stop', 'start 0']);
  });

  test('runs again after what it reads changes', () => {
    render(<Ticker log={log} />);
    taken();
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button').textContent).toBe('ticks 1');
    expect(taken()).toEqual(['stop', 'start 1']);
  });

  test('needs an owner when the factory is called by itself', () => {
    expect(() => createTicker(log)).toThrow('needs an owner');
  });
});

test('P0 #2 (2b): $effect.pre cleanup unmounting via flushSync reads live state and writes shared state', () => {
  render(<PreUnmountParent log={log} />);
  fireEvent.click(screen.getByRole('button', { name: 'unmount-pre' }));
  expect(taken()).toEqual(['frozen=false']);
  expect(cart.items.map((item) => item.name)).toEqual(['pre-cleanup']);
});
