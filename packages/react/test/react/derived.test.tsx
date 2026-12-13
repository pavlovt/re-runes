import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, Suspense } from 'react';
import { beforeEach, describe, expect, test } from 'vitest';
import { proxyVersion } from '@re-runes/core';
import {
  DerivedSignal,
  DerivedUse,
  Doubles,
  Late,
  ModuleList,
  OpenTodos,
  RawProxy,
  Wrapped,
} from './fixtures/derived';
import { cart, count, reset } from './fixtures/store';
import { renders } from './helpers';

beforeEach(() => {
  reset();
  delete renders.Item;
});

const text = (id: string) => screen.getByTestId(id).textContent;

describe('derived values that hold state', () => {
  test('a module derived returning a list is frozen in render and stays current', () => {
    cart.items.push({ name: 'a' }, { name: 'b' });
    render(<ModuleList />);
    expect(screen.getByTestId('module-list').dataset.frozen).toBe('true');
    act(() => void (cart.items[0]!.name = 'z'));
    expect(text('module-list')).toBe('z,b');
  });

  test('a local derived wrapping module state stays current', () => {
    render(<Wrapped />);
    act(() => void cart.items.push({ name: 'a' }));
    expect(text('wrapped')).toBe('1');
  });

  test('raw state holding a proxy follows changes inside it', () => {
    render(<RawProxy />);
    act(() => void cart.items.push({ name: 'a' }));
    expect(text('raw-proxy')).toBe('1');
  });

  test('render sees frozen items, handlers see live ones', () => {
    const frozen: boolean[] = [];
    render(<OpenTodos onRender={(value) => frozen.push(value)} />);
    expect(renders.Item).toBe(2);
    fireEvent.click(screen.getByText('edit'));
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['A', 'b']);
    expect(frozen).not.toContain(false);
    expect(renders.Item).toBe(3);
  });
});

describe('subscriptions of derived values', () => {
  test('none are left after rerenders and unmount', () => {
    const view = (label: number) => (
      <StrictMode>
        <Doubles label={label} />
      </StrictMode>
    );
    const { rerender, unmount } = render(view(0));
    for (let i = 1; i <= 5; i++) rerender(view(i));
    unmount();
    expect([count.subs.size, proxyVersion(cart)!.subs.size]).toEqual([0, 0]);
  });

  test('a write between render and commit is not missed', () => {
    const { rerender } = render(<Late show={false} />);
    rerender(<Late show />);
    expect(text('late')).toBe('5');
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const tick = () => act(() => new Promise<void>((r) => queueMicrotask(r)));

describe('P2: $derived with use(promise) inside Suspense', () => {
  test('mount and key update resolve instead of caching SuspenseException', async () => {
    const p1 = deferred<string>();
    const p2 = deferred<string>();

    let rerender!: (ui: React.ReactElement) => void;
    await act(async () => {
      ({ rerender } = render(
        <Suspense fallback={<p data-testid="fb">loading</p>}>
          <DerivedUse key="k1" promise={p1.promise} label="first" />
        </Suspense>,
      ));
    });
    expect(text('fb')).toBe('loading');

    await act(async () => p1.resolve('alpha'));
    expect(text('derived-use')).toBe('first:alpha');

    await act(async () => {
      rerender(
        <Suspense fallback={<p data-testid="fb">loading</p>}>
          <DerivedUse key="k2" promise={p2.promise} label="second" />
        </Suspense>,
      );
    });
    expect(text('fb')).toBe('loading');

    await act(async () => p2.resolve('beta'));
    expect(text('derived-use')).toBe('second:beta');

    const p3 = deferred<string>();
    await act(async () => {
      rerender(
        <Suspense fallback={<p data-testid="fb">loading</p>}>
          <DerivedUse key="k2" promise={p3.promise} label="third" />
        </Suspense>,
      );
    });
    expect(text('fb')).toBe('loading');

    await act(async () => p3.resolve('gamma'));
    expect(text('derived-use')).toBe('third:gamma');
  });
});

describe('P2: $derived AbortSignal on real unmount', () => {
  test('survives StrictMode mount and aborts on real unmount (normal and StrictMode)', async () => {
    const normalSignals: AbortSignal[] = [];
    const onNormal = (s: AbortSignal) => void normalSignals.push(s);
    const normal = render(<DerivedSignal factor={1} onSignal={onNormal} />);
    await tick();
    expect(normalSignals).toHaveLength(1);
    expect(normalSignals[0]!.aborted).toBe(false);
    normal.unmount();
    await tick();
    expect(normalSignals[0]!.aborted).toBe(true);

    const strictSignals: AbortSignal[] = [];
    const onStrict = (s: AbortSignal) => void strictSignals.push(s);
    const strict = render(
      <StrictMode>
        <DerivedSignal factor={2} onSignal={onStrict} />
      </StrictMode>,
    );
    await tick();
    expect(strictSignals.length).toBeGreaterThanOrEqual(1);
    expect(strictSignals.every((s) => !s.aborted)).toBe(true);
    strict.unmount();
    await tick();
    expect(strictSignals.every((s) => s.aborted)).toBe(true);
  });

  test('still aborts synchronously when deps are replaced', () => {
    const signals: AbortSignal[] = [];
    const onSignal = (s: AbortSignal) => void signals.push(s);
    const { rerender } = render(<DerivedSignal factor={1} onSignal={onSignal} />);
    const first = signals.at(-1)!;
    expect(first.aborted).toBe(false);

    rerender(<DerivedSignal factor={2} onSignal={onSignal} />);
    expect(first.aborted).toBe(true);
    expect(signals.at(-1)!.aborted).toBe(false);
  });
});
