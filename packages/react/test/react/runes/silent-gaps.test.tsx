// A render that reads shared state its component does not follow warns, in development.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, beforeEach, expect, test, vi, type MockInstance } from 'vitest';
import { Box, box, gaps } from '../sources/silent-gaps.rune';
import { AfterHook, Owner, Parent, ParentReadsItems, ShowOther } from '../sources/silent-gaps';

// Not transformed, as a component from a package is not.
function PlainItems() {
  return <b data-testid="plain">{gaps.items.length}</b>;
}
function PlainTheme() {
  return <b data-testid="plain">{gaps.theme}</b>;
}
function PlainLabel() {
  return <b data-testid="plain">{box.label}</b>;
}
function PlainHandler() {
  const [shown, show] = useState('');
  return <button onClick={() => show(String(gaps.items.length))}>handler {shown}</button>;
}

// No runes: it keeps an instance in `useState` and hands it down.
function Holder({ initial }: { initial: Box }) {
  const [held] = useState(initial);
  return <ShowOther held={held} />;
}

let warn: MockInstance<typeof console.warn>;
const ours = () =>
  warn.mock.calls.map((call) => String(call[0])).filter((text) => text.startsWith('re-runes:'));

beforeEach(() => {
  gaps.items.length = 0;
  gaps.owner = 'ann';
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

test('a component without runes that reads shared state, under one with runes, warns', () => {
  render(
    <Parent>
      <PlainItems />
    </Parent>,
  );
  const messages = ours();
  expect(messages).toHaveLength(1);
  expect(messages[0]).toContain('items');
  expect(messages[0]).toContain('will not update');

  // The warning is right: it does not follow the state.
  act(() => void gaps.items.push('apple'));
  expect(screen.getByTestId('plain').textContent).toBe('0');
});

// Each warning is once per state and key for good, so each test reads a key of its own.
test('the same read warns once, however often it renders', () => {
  render(
    <Parent>
      <PlainTheme />
    </Parent>,
  );
  fireEvent.click(screen.getByText('n 0'));
  fireEvent.click(screen.getByText('n 1'));
  const messages = ours();
  expect(messages).toHaveLength(1);
  expect(messages[0]).toContain('theme');
});

test('a field of a class instance warns too, naming the field', () => {
  render(
    <Parent>
      <PlainLabel />
    </Parent>,
  );
  const messages = ours();
  expect(messages).toHaveLength(1);
  expect(messages[0]).toContain('label');
});

test('a component with runes that reads shared state does not warn', () => {
  render(<Owner />);
  act(() => void (gaps.owner = 'bob'));
  expect(screen.getByTestId('owner').textContent).toBe('bob');
  expect(ours()).toEqual([]);
});

test('nor does a read in a custom hook component after the hook with its own runes', () => {
  render(<AfterHook />);
  expect(screen.getByTestId('after-hook').textContent).toBe('0 ann a');
  expect(ours()).toEqual([]);
});

test('nor does StrictMode, which renders twice', () => {
  render(
    <StrictMode>
      <Owner />
      <AfterHook />
    </StrictMode>,
  );
  expect(ours()).toEqual([]);
});

test('a plain child that reads what its parent with runes follows does not warn', () => {
  render(
    <ParentReadsItems>
      <PlainItems />
    </ParentReadsItems>,
  );
  expect(ours()).toEqual([]);
});

test('a read in an event handler is not a render', () => {
  render(
    <Parent>
      <PlainHandler />
    </Parent>,
  );
  fireEvent.click(screen.getByText('handler'));
  expect(ours()).toEqual([]);
});

test('an instance that reaches a component with runes through useState and props warns', () => {
  render(<Holder initial={new Box()} />);
  const messages = ours();
  expect(messages).toHaveLength(1);
  expect(messages[0]).toContain('other');
});

// The warning came only under a component with runes, so a page that `exclude` leaves out had none (review of D-20).
test('with no runes component in the tree, it warns too', async () => {
  function Alone() {
    return <b>{gaps.alone}</b>;
  }
  render(<Alone />);
  await act(async () => {});
  expect(ours()).toEqual([expect.stringContaining('read `alone`')]);
});

test('a read in an event handler or a module is none of a render', async () => {
  render(<button onClick={() => void gaps.handled}>go</button>);
  fireEvent.click(screen.getByText('go'));
  void gaps.handled;
  await act(async () => {});
  expect(ours()).toEqual([]);
});
