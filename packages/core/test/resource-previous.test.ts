// M72: with `keepPrevious` nothing said whose data `current` is. `previous` does. The rows are those of the table in
// DESIGN.md, "Whose data is shown".
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { effect, signal } from '../src/graph';
import { setHydrating } from '../src/hydration';
import { keyed, pages, resource, type ResourceOptions } from '../src/reactivity';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const stops: (() => void)[] = [];

beforeEach(() => void vi.stubGlobal('document', {}));
afterEach(async () => {
  for (const stop of stops.splice(0)) stop();
  await settle();
  setHydrating(false);
  vi.unstubAllGlobals();
});

function setup(options: ResourceOptions<string> = { keepPrevious: true }) {
  const id = signal<string | null>('a');
  let fails = false;
  const thing = resource(
    () => id.get(),
    async (source) => {
      if (fails) throw new Error('no');
      return source.toUpperCase();
    },
    options,
  );
  const seen: string[] = [];
  const read = () =>
    void stops.push(effect(() => void seen.push([thing.current ?? '-', thing.loading && 'loading', thing.previous && 'previous'].filter(Boolean).join(' '))));
  return { id, thing, seen, read, fail: () => void (fails = true) };
}

describe('previous', () => {
  test('is `true` while the data of the value before shows, and not for a refetch', async () => {
    const { id, thing, seen, read } = setup();
    read();
    await settle();
    id.set('b');
    await settle();
    await thing.refetch();
    expect(seen).toEqual(['- loading', 'A', 'A loading previous', 'B', 'B loading', 'B']);
  });

  test('is `false` without `keepPrevious`, and where the new value has an answer', async () => {
    const plain = setup({});
    plain.read();
    await settle();
    plain.id.set('b');
    await settle();
    expect(plain.seen).toEqual(['- loading', 'A', '- loading', 'B']);
    const fresh = setup({ keepPrevious: true, staleTime: Infinity });
    fresh.thing.set('b!', { for: 'b' });
    fresh.read();
    await settle();
    fresh.id.set('b');
    expect(fresh.seen.at(-1)).toBe('b!');
  });

  test('is `false` where nothing of the value before had come, also with `initial`', async () => {
    const { id, seen, read } = setup();
    read();
    id.set('b');
    expect(seen.at(-1)).toBe('- loading');
    await settle();
    expect(seen.at(-1)).toBe('B');
  });

  test('stays over a second change, an idle source and a failure', async () => {
    const { id, seen, read, fail } = setup();
    read();
    await settle();
    id.set('b');
    id.set('c');
    expect(seen.at(-1)).toBe('A loading previous');
    id.set(null);
    expect(seen.at(-1)).toBe('A previous');
    fail();
    id.set('d');
    await settle();
    expect(seen.at(-1)).toBe('A previous');
  });

  test('ends with a write and with `clear()`', async () => {
    const { id, thing, seen, read } = setup();
    read();
    await settle();
    id.set('b');
    thing.set('mine');
    expect(seen.at(-1)).toBe('mine');
    id.set('c');
    expect(seen.at(-1)).toBe('mine loading previous');
    thing.clear();
    expect(seen.at(-1)).toBe('- loading');
  });

  test('a reader of it alone runs when it changes, and one that comes later sees it', async () => {
    const { id, thing } = setup();
    await thing.load();
    const seen: boolean[] = [];
    id.set('b');
    expect(thing.previous).toBe(true);
    stops.push(effect(() => void seen.push(thing.previous)));
    await settle();
    expect(seen.filter((one, n) => one !== seen[n - 1])).toEqual([true, false]);
  });

  test('for `pages`, while the list of another filter loads', async () => {
    const name = signal('a');
    const list = pages(() => name.get(), async (source) => source, { next: () => undefined, keepPrevious: true });
    stops.push(effect(() => void list.current));
    await settle();
    name.set('b');
    expect([list.current, list.previous]).toEqual([['a'], true]);
    await settle();
    expect([list.current, list.previous]).toEqual([['b'], false]);
  });

  test('a member of `keyed` has one source value, so it is `false`', async () => {
    const family = keyed((id: string) => resource(async () => id, { keepPrevious: true }));
    await family.of('a').load();
    expect(family.of('b').previous).toBe(false);
  });

  test('is `false` on the server and while hydrating', async () => {
    const { id, thing } = setup();
    await thing.load();
    id.set('b');
    setHydrating(true);
    expect(thing.previous).toBe(false);
    setHydrating(false);
    vi.stubGlobal('document', undefined);
    expect(thing.previous).toBe(false);
  });
});
