// `useKeepPrevious`: the answer of the key before, while the one of now has none. With and without React Compiler.
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { Feed, Filled, List, ThroughHook } from '../sources/keep-previous';
import { asked, filled, lists, view } from '../sources/keep-previous.rune';

const shown = () => [document.querySelector('b')!.textContent, document.querySelector('b')!.getAttribute('aria-busy')];
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const answer = (id: string, ...rows: string[]) => act(async () => asked.find((one) => one.id === id)!.answer(rows));

beforeEach(() => {
  asked.length = 0;
  view.id = 'a';
  for (const one of [...lists.values(), ...filled.values()]) one.clear();
});
afterEach(cleanup);

test.each([false, true])('the rows of the key before stay until the new ones come (StrictMode: %s)', async (strict) => {
  const { rerender } = render(<List id="a" />, strict ? { wrapper: StrictMode } : {});
  await settle();
  expect(shown()).toEqual(['loading', 'false']);
  await answer('a', 'A1', 'A2');
  expect(shown()).toEqual(['A1,A2', 'false']);
  rerender(<List id="b" />);
  expect(shown()).toEqual(['A1,A2', 'true']);
  await settle();
  rerender(<List id="c" />);
  await settle();
  expect(shown()).toEqual(['A1,A2', 'true']);
  await answer('b', 'B');
  expect(shown()).toEqual(['A1,A2', 'true']);
  await answer('c', 'C');
  expect(shown()).toEqual(['C', 'false']);
  rerender(<List id="a" />);
  expect(shown()).toEqual(['A1,A2', 'false']);
  expect(asked.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
});

test('a write to the key of now shows, and so does its error', async () => {
  const { rerender } = render(<List id="a" />);
  await settle();
  await answer('a', 'A');
  rerender(<List id="b" />);
  await settle();
  await act(async () => void fireEvent.click(document.querySelector('b')!));
  expect(shown()).toEqual(['set', 'false']);
  rerender(<List id="d" />);
  await settle();
  expect(shown()).toEqual(['set', 'true']);
  await act(async () => asked.find((one) => one.id === 'd')!.fail(new Error('no')));
  expect(shown()).toEqual(['failed', 'false']);
});

test('with an `initial`, an empty answer, and a key that goes and comes', async () => {
  render(<Filled />);
  await settle();
  expect(shown()).toEqual(['', 'false']);
  await answer('a', 'A');
  expect(shown()).toEqual(['A', 'false']);
  await act(async () => void (view.id = 'b'));
  await settle();
  expect(shown()).toEqual(['A', 'true']);
  await answer('b');
  expect(shown()).toEqual(['', 'false']);
  await act(async () => void (view.id = undefined));
  expect(shown()[0]).toBe('none');
  await act(async () => void (view.id = 'a'));
  expect(shown()).toEqual(['A', 'false']);
});

test('in a custom hook', async () => {
  const { rerender } = render(<ThroughHook id="a" />);
  await settle();
  await answer('a', 'A1', 'A2');
  rerender(<ThroughHook id="e" />);
  await settle();
  expect(shown()[0]).toBe('2');
  await answer('e', 'E');
  expect(shown()[0]).toBe('1');
});

test('a list of pages, whose `more()` reaches the key of now', async () => {
  const { rerender } = render(<Feed id="a" />);
  await settle();
  await answer('a1', 'A1');
  await act(async () => void fireEvent.click(document.querySelector('b')!));
  await answer('a2', 'A2');
  expect(shown()).toEqual(['A1|A2', 'false']);
  rerender(<Feed id="b" />);
  await settle();
  expect(shown()).toEqual(['A1|A2', 'true']);
  await answer('b1', 'B1');
  await act(async () => void fireEvent.click(document.querySelector('b')!));
  await answer('b2', 'B2');
  expect(shown()).toEqual(['B1|B2', 'false']);
});
