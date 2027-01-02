import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { Count, Deps, Filled, List, Maybe, fired } from '../sources/zz-rev-b-kp';
import { asked, counts, filled, lists, maybe, view } from '../sources/zz-rev-b-kp.rune';

const shown = () => [document.querySelector('b')!.textContent, document.querySelector('b')!.getAttribute('aria-busy')];
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const answer = (id: string, value: unknown) => act(async () => asked.findLast((one) => one.id === id)!.answer(value));

beforeEach(() => {
  asked.length = 0;
  view.id = 'a';
  for (const one of [...lists.values(), ...counts.values(), ...maybe.values(), ...filled.values()]) one.clear();
});
afterEach(cleanup);

test('B1: clear() of the key that is shown drops what is shown', async () => {
  render(<List id="a" />);
  await settle();
  await answer('a', ['A']);
  expect(shown()).toEqual(['A', 'false']);
  await act(async () => lists.of('a').clear());
  await settle();
  expect(shown()).toEqual(['loading', 'false']);
});

test('B2: clear() of all, while the key before is shown, drops it', async () => {
  const { rerender } = render(<List id="a" />);
  await settle();
  await answer('a', ['A']);
  rerender(<List id="b" />);
  await settle();
  expect(shown()).toEqual(['A', 'true']);
  await act(async () => lists.values().forEach((one) => one.clear()));
  await settle();
  expect(shown()).toEqual(['loading', 'false']);
});

test('A1: a key that comes back with an answer equal to `initial` shows its own answer', async () => {
  const { rerender } = render(<Count id="a" />);
  await settle();
  await answer('a', 5);
  rerender(<Count id="b" />);
  await settle();
  await answer('b', 0);
  expect(shown()).toEqual(['0', 'false']);
  rerender(<Count id="a" />);
  await settle();
  expect(shown()).toEqual(['5', 'false']);
  rerender(<Count id="b" />);
  expect(shown()).toEqual(['0', 'false']);
  await settle();
  expect(shown()).toEqual(['0', 'false']);
});

test('A2: a key that comes back with an answer of undefined shows its own answer', async () => {
  const { rerender } = render(<Maybe id="a" />);
  await settle();
  await answer('a', 'A');
  rerender(<Maybe id="b" />);
  await settle();
  await answer('b', undefined);
  expect(shown()).toEqual(['done:undefined', 'false']);
  rerender(<Maybe id="a" />);
  await settle();
  rerender(<Maybe id="b" />);
  await settle();
  expect(shown()[0]).toMatch(/undefined/);
});

test('A3: a refetch of an answer equal to `initial` is not `previous`', async () => {
  render(<Count id="a" />);
  await settle();
  await answer('a', 0);
  expect(shown()).toEqual(['0', 'false']);
  await act(async () => void counts.of('a').refetch());
  expect(shown()).toEqual(['0', 'false']);
});

test('C: after no resource, a new key does not show what was before that', async () => {
  render(<Filled />);
  await settle();
  await answer('a', ['A']);
  await act(async () => void (view.id = undefined));
  expect(shown()[0]).toBe('none');
  await act(async () => void (view.id = 'c'));
  await settle();
  expect(shown()).toEqual(['empty', 'false']);
});

test('D: after a failed key, `initial` is not shown as previous', async () => {
  render(<Filled />);
  await settle();
  await answer('a', ['A']);
  await act(async () => void (view.id = 'b'));
  await settle();
  await act(async () => asked.findLast((one) => one.id === 'b')!.fail(new Error('no')));
  await act(async () => void (view.id = 'c'));
  await settle();
  expect(shown()).toEqual(['empty', 'false']);
});

test('E: a method keeps its identity while the key before is shown', async () => {
  fired.length = 0;
  const { rerender } = render(<Deps id="a" tick={0} />);
  await settle();
  await answer('a', ['A']);
  fired.length = 0;
  rerender(<Deps id="a" tick={1} />);
  rerender(<Deps id="a" tick={2} />);
  expect(fired).toEqual([]);
  rerender(<Deps id="b" tick={3} />);
  await settle();
  expect(shown()).toEqual(['A', 'true']);
  fired.length = 0;
  rerender(<Deps id="b" tick={4} />);
  rerender(<Deps id="b" tick={5} />);
  expect(fired).toEqual([]);
});
