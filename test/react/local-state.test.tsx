import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, test } from 'vitest';
import { CaptureBug, Counter, EffectWriter, Raw, Todos } from './fixtures/counter';
import { cart, reset } from './fixtures/store';

beforeEach(reset);

const click = (name: string) => fireEvent.click(screen.getByText(name));

describe('local state', () => {
  test('a primitive re-renders the component, with its derived value', () => {
    render(<Counter />);
    const button = screen.getByRole('button');
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button.textContent).toBe('2 / 4');
  });

  test('an object re-renders the component on mutation', () => {
    render(<Todos />);
    click('add');
    expect(screen.getByTestId('titles').textContent).toBe('a,b');
    click('rename');
    expect(screen.getByTestId('titles').textContent).toBe('A,b');
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['A', 'b']);
  });

  test('raw state re-renders when replaced', () => {
    render(<Raw />);
    click('replace');
    expect(screen.getByTestId('raw').textContent).toBe('2');
  });

  test('render sees frozen state and handlers see live state', () => {
    const seen: boolean[] = [];
    render(<Todos onRender={(items) => seen.push(Object.isFrozen(items))} />);
    click('add');
    click('rename');
    expect(seen.length).toBeGreaterThan(1);
    expect(seen).not.toContain(false);
  });

  test('effects can mutate state', async () => {
    await act(async () => void render(<EffectWriter />));
    expect(screen.getByTestId('names').textContent).toBe('layout,passive');
  });

  test('effects can mutate state in StrictMode', async () => {
    await act(
      async () =>
        void render(
          <StrictMode>
            <EffectWriter />
          </StrictMode>,
        ),
    );
    expect(cart.items.map((item) => item.name)).toContain('passive');
  });

  test('mutating a value kept from render throws, naming the fix', async () => {
    let captured: string[] = [];
    await act(async () => void render(<CaptureBug onCapture={(items) => (captured = items)} />));
    expect(captured).toEqual(['a']);
    expect(() => captured.push('x')).toThrow(/read-only snapshot.*cart\.items\.push/);
  });
});
