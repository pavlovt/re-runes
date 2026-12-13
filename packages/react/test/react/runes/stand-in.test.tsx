import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, test } from 'vitest';
import { standIn, withRunes } from '../../../src/react/runes';
import {
  box,
  fnGetterCalls,
  getterCalls,
  resetStandInStore,
} from '../sources/stand-in-store.rune';
import {
  BoxView,
  FnHolderView,
  FrozenView,
  HolderView,
  StrictBoxView,
} from '../sources/stand-in';

beforeEach(resetStandInStore);

describe('#12(a) descriptor inspection', () => {
  test('useStandIn inspects descriptors without extra getter calls', () => {
    const { rerender } = render(<HolderView tick={0} />);
    expect(screen.getByTestId('holder').textContent).toBe('0:2');
    expect(getterCalls).toBe(1);

    rerender(<HolderView tick={1} />);
    expect(screen.getByTestId('holder').textContent).toBe('1:2');
    expect(getterCalls).toBe(1);

    fireEvent.click(screen.getByTestId('holder'));
    expect(screen.getByTestId('holder').textContent).toBe('1:4');
    expect(getterCalls).toBe(2);
  });

  test('useFunctionHolder inspects descriptors without invoking enumerable getters', () => {
    const { rerender } = render(<FnHolderView tick={0} />);
    expect(screen.getByTestId('fn-holder').textContent).toBe('0:10');
    expect(fnGetterCalls).toBe(0);

    rerender(<FnHolderView tick={1} />);
    expect(screen.getByTestId('fn-holder').textContent).toBe('1:10');
    expect(fnGetterCalls).toBe(0);
  });
});

describe('#12(b) Proxy-based standIn keeping this on live', () => {
  test('methods deleting, adding dynamic properties, and checking this === live', () => {
    render(<BoxView />);
    expect(screen.getByTestId('box-self').textContent).toBe('true');
    expect(screen.getByTestId('box-extra').textContent).toBe('present');
    expect(screen.getByTestId('box-dyn').textContent).toBe('none');

    fireEvent.click(screen.getByRole('button', { name: 'drop' }));
    expect(screen.getByTestId('box-extra').textContent).toBe('gone');
    expect('extra' in box).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'add' }));
    expect(screen.getByTestId('box-dyn').textContent).toBe('42');
    expect(box.dyn).toBe(42);
  });

  test('detached method calls preserve this and identity in StrictMode', () => {
    const rendered: Array<() => void> = [];
    const committed: Array<() => void> = [];

    const { rerender } = render(
      <StrictMode>
        <StrictBoxView
          other={0}
          onRenderFn={(fn) => void rendered.push(fn)}
          onCommitFn={(fn) => void committed.push(fn)}
        />
      </StrictMode>,
    );
    expect(screen.getByTestId('strict-btn').textContent).toBe('0:0:ok');
    const mountFn = committed.at(-1)!;

    // Unrelated re-render in StrictMode (double-rendered) preserves identity.
    const beforeUpdate = rendered.length;
    rerender(
      <StrictMode>
        <StrictBoxView
          other={1}
          onRenderFn={(fn) => void rendered.push(fn)}
          onCommitFn={(fn) => void committed.push(fn)}
        />
      </StrictMode>,
    );
    expect(screen.getByTestId('strict-btn').textContent).toBe('1:0:ok');
    expect(rendered.slice(beforeUpdate).every((fn) => fn === mountFn)).toBe(true);
    expect(committed.every((fn) => fn === mountFn)).toBe(true);

    // Detached click preserves `this === strictBox` and getter change still preserves method identity.
    const beforeClick = rendered.length;
    fireEvent.click(screen.getByTestId('strict-btn'));
    expect(screen.getByTestId('strict-btn').textContent).toBe('1:1:ok');
    expect(rendered.slice(beforeClick).every((fn) => fn === mountFn)).toBe(true);
    expect(committed.every((fn) => fn === mountFn)).toBe(true);
  });

  test('class instance with #private fields and methods passed to standIn', () => {
    class SecretBox {
      #count = 0;
      label = 'init';
      get value() {
        return this.#count;
      }
      inc() {
        this.#count++;
        return this.#count;
      }
    }

    const secret = new SecretBox();
    const proxy = standIn(secret as unknown as Record<PropertyKey, unknown>, null, null);
    expect(proxy.value).toBe(0);
    const detachedInc = proxy.inc as () => number;
    expect(detachedInc()).toBe(1);
    expect(proxy.value).toBe(1);
    expect(secret.value).toBe(1);

    proxy.label = 'next';
    expect(secret.label).toBe('next');

    // Within withRunes (snapshotMode() === true) still reads getter and binds prototype method.
    const readInRender = withRunes(() => {
      const fn = proxy.inc as () => number;
      return { val: proxy.value, same: fn === detachedInc };
    });
    expect(readInRender()).toEqual({ val: 1, same: true });
  });

  test('Object.freeze(live) falls back without Proxy invariant TypeError', () => {
    render(<FrozenView />);
    expect(screen.getByTestId('frozen-n').textContent).toBe('0');
    expect(screen.getByTestId('frozen-self').textContent).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'inc-frozen' }));
    expect(screen.getByTestId('frozen-n').textContent).toBe('1');

    // Direct standIn with frozen object and wrap function.
    const frozen = Object.freeze({
      count: 7,
      inc() {
        return this.count;
      },
    });
    const cache = new WeakMap<object, object>();
    const wrap = (fn: object) => {
      let wrapped = cache.get(fn);
      if (!wrapped) {
        wrapped = new Proxy(fn, {
          apply(target, self, args) {
            return Reflect.apply(target as (...a: unknown[]) => unknown, self, args);
          },
        });
        cache.set(fn, wrapped);
      }
      return wrapped;
    };
    const proxy = standIn(frozen, null, wrap);
    const inc = proxy.inc as () => number;
    expect(inc()).toBe(7);
    expect(proxy.inc).toBe(inc);
    expect(() =>
      act(() => {
        (proxy as Record<string, unknown>).count = 9;
      }),
    ).toThrow(TypeError);
  });
});
