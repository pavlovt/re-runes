// `useKeepPrevious`: the answer of the key before, while the one of now has none. With and without React Compiler.
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Count, Feed, Filled, List, Listening, Small, ThroughHook } from '../sources/keep-previous';
import { asked, counts, few, filled, lists, view } from '../sources/keep-previous.rune';

const shown = () => [document.querySelector('b')!.textContent, document.querySelector('b')!.getAttribute('aria-busy')];
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const answer = (id: string, ...rows: string[]) => act(async () => asked.filter((one) => one.id === id).at(-1)!.answer(rows));

beforeEach(() => {
  asked.length = 0;
  view.id = 'a';
  for (const one of [...lists.values(), ...filled.values(), ...counts.values()]) one.clear();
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

test('what was cleared is not shown, of the key of now or of the one before', async () => {
  const { rerender } = render(<List id="a" />);
  await settle();
  await answer('a', 'A');
  act(() => lists.of('a').clear());
  expect(shown()).toEqual(['loading', 'false']);
  await settle();
  await answer('a', 'A');
  rerender(<List id="b" />);
  expect(shown()).toEqual(['A', 'true']);
  act(() => lists.values().forEach((one) => one.clear()));
  expect(shown()).toEqual(['loading', 'false']);
});

test('an answer that is the same as `initial` is one', async () => {
  const { rerender } = render(<Count id="a" />);
  await settle();
  await answer('a', '5');
  rerender(<Count id="b" />);
  await settle();
  expect(shown()).toEqual(['5', 'true']);
  await answer('b', '0');
  act(() => void counts.of('b').refetch());
  expect(shown()).toEqual(['0', 'false']);
  await settle();
  await answer('b', '0');
  rerender(<Count id="a" />);
  await settle();
  rerender(<Count id="b" />);
  await settle();
  expect(shown()).toEqual(['0', 'false']);
});

test('after no resource, and after a key that failed, nothing is kept', async () => {
  const { rerender } = render(<Count id="a" />);
  await settle();
  await answer('a', '5');
  rerender(<Count id="b" />);
  await settle();
  await act(async () => asked.at(-1)!.fail(new Error('no')));
  expect(shown()[0]).toBe('failed');
  rerender(<Count id="c" />);
  expect(shown()).toEqual(['0', 'false']);
  cleanup();

  render(<Filled />);
  await settle();
  await answer('a', 'A');
  await act(async () => void (view.id = undefined));
  await act(async () => void (view.id = 'c'));
  expect(shown()).toEqual(['', 'false']);
});

test('what was shown goes when its own member is cleared or deleted, and not when `max` drops it', async () => {
  const { rerender } = render(<List id="a" />);
  for (const gone of ['a', 'd']) {
    rerender(<List id={gone} />);
    await settle();
    await answer(gone, 'A');
    rerender(<List id="b" />);
    expect(shown()).toEqual(['A', 'true']);
    act(() => void (gone === 'a' ? lists.delete(gone) : lists.get(gone)!.clear()));
    expect(shown()).toEqual(['loading', 'false']);
  }
  cleanup();

  const now = vi.spyOn(Date, 'now');
  let at = Date.now();
  const later = () => now.mockReturnValue((at += 5000));
  try {
    const small = render(<Small id="a" />);
    await settle();
    await answer('a', 'A');
    later();
    await act(async () => void few.of('x').load());
    await answer('x', 'X');
    later();
    small.rerender(<Small id="b" />);
    await settle();
    later();
    small.rerender(<Small id="c" />);
    await settle();
    expect(few.keys()).not.toContain('a');
    expect(shown()).toEqual(['A', 'true']);
    // Nobody reaches the one that was dropped: to clear the one that waits says the same.
    act(() => few.values().forEach((one) => one.clear()));
    expect(shown()).toEqual(['loading', 'false']);
  } finally {
    now.mockRestore();
  }
});

test('a method is the same one while the key waits', async () => {
  let ran = 0;
  const log = () => void ran++;
  render(<List id="a" />);
  await settle();
  await answer('a', 'A');
  cleanup();
  const at = (id: string, n: number) => <Listening id={id} n={n} log={log} />;
  const first = render(at('a', 0));
  first.rerender(at('b', 1));
  const before = ran;
  first.rerender(at('b', 2));
  first.rerender(at('b', 3));
  expect(ran).toBe(before);
});
