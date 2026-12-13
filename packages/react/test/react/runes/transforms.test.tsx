import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { expect, test, vi } from 'vitest';
import { appState, swapButton } from '../sources/transforms-store.rune';
import {
  BigIntCounter,
  ComputedAccessors,
  DefaultedProp,
  defaultCalls,
  ForwardField,
  GenericBox,
  MemberTagView,
  RenderPropView,
  renderPropRenders,
} from '../sources/transforms';

test('Bug 4: forwardRef keeps arity, default param runs once, and generics render', () => {
  const err = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    expect((ForwardField as unknown as { render: { length: number } }).render.length).toBe(2);
    const ref = createRef<HTMLInputElement>();
    render(<ForwardField ref={ref} label="name" />);
    expect(ref.current).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByTestId('forward').getAttribute('value')).toBe('name:1');
    expect(err).not.toHaveBeenCalled();

    defaultCalls.count = 0;
    render(<DefaultedProp />);
    expect(screen.getByTestId('defaulted').textContent).toBe('def:1');
    expect(defaultCalls.count).toBe(1);

    render(<GenericBox item={{ text: 'ok', extra: 1 }} />);
    expect(screen.getByTestId('generic').textContent).toBe('ok:0');
  } finally {
    err.mockRestore();
  }
});

test('Bug 5: on* render prop returning JSX tracks shared state reads while onClick does not', () => {
  renderPropRenders.count = 0;
  render(<RenderPropView />);
  expect(screen.getByTestId('rp-title').textContent).toBe('hello');
  expect(renderPropRenders.count).toBe(1);

  fireEvent.click(screen.getByRole('button', { name: 'click' }));
  expect(renderPropRenders.count).toBe(1);

  act(() => {
    appState.title = 'world';
  });
  expect(screen.getByTestId('rp-title').textContent).toBe('world');
  expect(renderPropRenders.count).toBe(2);
});

test('Bug 6: <ui.Button /> and <local.Tag /> update when component state changes', () => {
  render(<MemberTagView />);
  expect(screen.getByTestId('ui-btn').textContent).toBe('A:ok');
  expect(screen.getByTestId('local-tag').textContent).toBe('A:x');

  act(() => {
    swapButton();
  });
  expect(screen.getByTestId('ui-btn').textContent).toBe('B:ok');

  fireEvent.click(screen.getByRole('button', { name: 'swap-local' }));
  expect(screen.getByTestId('local-tag').textContent).toBe('B:x');
});

test('Bug 11: computed accessor pairs preserve both get and set even when distinct keys alias', () => {
  render(<ComputedAccessors k="x" k1="same" k2="same" />);
  expect(screen.getByTestId('acc-same').textContent).toBe('0');
  expect(screen.getByTestId('acc-distinct').textContent).toBe('0');

  fireEvent.click(screen.getByRole('button', { name: 'inc-same' }));
  expect(screen.getByTestId('acc-same').textContent).toBe('1');
  expect(screen.getByTestId('acc-distinct').textContent).toBe('1');

  fireEvent.click(screen.getByRole('button', { name: 'inc-distinct' }));
  expect(screen.getByTestId('acc-same').textContent).toBe('11');
  expect(screen.getByTestId('acc-distinct').textContent).toBe('11');
});

test('Bug 12: BigInt n++ statement updates without throwing', () => {
  render(<BigIntCounter />);
  const btn = screen.getByTestId('bigint');
  expect(btn.textContent).toBe('0');
  fireEvent.click(btn);
  expect(btn.textContent).toBe('1');
  fireEvent.click(btn);
  expect(btn.textContent).toBe('2');
});
