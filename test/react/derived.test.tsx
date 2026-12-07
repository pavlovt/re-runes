import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, test } from 'vitest';
import { proxyVersion } from '../../src/core/proxy';
import { Doubles, Late, ModuleList, OpenTodos, RawProxy, Wrapped } from './fixtures/derived';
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
