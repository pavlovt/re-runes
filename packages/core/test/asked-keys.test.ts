// Found in the review of U-5: a render makes a source for the key that it reads, and one that is thrown away (a
// component that suspends and never shows) left it for good.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { keySources, proxy } from '../src/proxy';
import { ReactiveMap } from '../src/reactivity';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const record = () => proxy<Record<string, number>>({});
const map = () => new ReactiveMap<string, number>();
const kinds: [string, () => (key: string) => NonNullable<ReturnType<typeof keySources>>[number]][] = [
  ['an object', () => ((of) => (key) => keySources(of, [key])![0]!)(record())],
  ['a ReactiveMap', () => ((of) => (key) => keySources(of, ['get'], [key])![0]!)(map())],
];

test.each(kinds)('%s forgets the keys of renders that never showed', (_, make) => {
  const ask = make();
  const first = ask('first');
  const version = first.version;
  const held = ask('held');
  const stop = held.subscribe({ notify() {} } as never);
  for (let n = 0; n < 1000; n++) {
    ask(`k${n}`);
    vi.advanceTimersByTime(100);
  }
  expect(ask('first')).not.toBe(first);
  // A render that shows after all finds that its source is another one, and renders again.
  const late = first.subscribe({ notify() {} } as never);
  expect(first.version).not.toBe(version);
  expect(ask('held')).toBe(held);
  void [stop, late];
});

test.each(kinds)('%s keeps those of a render that may still show', (_, make) => {
  const ask = make();
  const all = Array.from({ length: 5000 }, (_, n) => ask(`k${n}`));
  expect(all.every((source, n) => ask(`k${n}`) === source)).toBe(true);
});
