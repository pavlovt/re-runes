// C-2: a test in Node, with no `document`, says that it is a browser.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { effect } from '../src/graph';
import { keyed, MediaQuery, persisted, resource, resourceGroup } from '../src/reactivity';
import { testAsBrowser } from '../src/testing';

const turn = () => new Promise((resolve) => setTimeout(resolve, 5));

beforeEach(() => testAsBrowser());
afterEach(() => {
  vi.unstubAllEnvs();
  testAsBrowser(false);
});

test('there is no document here', () => expect(typeof document).toBe('undefined'));

describe('testAsBrowser()', () => {
  test('`load()` keeps the answer, and a reader starts a resource', async () => {
    const todos = resource(async () => ['a'], { initial: [] as string[] });
    await todos.load();
    expect(todos.current).toEqual(['a']);

    const fetcher = vi.fn(async () => 1);
    const read = resource(fetcher, { refetchOnFocus: true, refetchInterval: 2 });
    const stop = effect(() => void read.current);
    await turn();
    expect(read.current).toBe(1);
    stop();
    await turn();
    const calls = fetcher.mock.calls.length;
    expect(calls).toBeGreaterThan(1);
    await turn();
    expect(fetcher).toHaveBeenCalledTimes(calls);
  });

  test('a group has its members, and `keyed` gives one for a key', async () => {
    const group = resourceGroup('all');
    const of = keyed((id: string) => resource(() => id, async () => id, { groups: [group] }));
    expect(of.of('a')).toBe(of.of('a'));
    await of.of('a').load();
    group.clear();
    expect(of.of('a').current).toBeUndefined();
  });

  test('`persisted` keeps its value, with no storage', async () => {
    const theme = persisted('theme', 'light');
    const stop = effect(() => void theme.current);
    theme.current = 'dark';
    await turn();
    expect(theme.current).toBe('dark');
    stop();
  });

  test('a value of the browser shows its fallback still', () => {
    expect(new MediaQuery('(width > 1px)', true).current).toBe(true);
  });

  test('`false` takes it back', async () => {
    testAsBrowser(false);
    const todos = resource(async () => ['a'], { initial: [] as string[] });
    todos.set(['a']);
    expect(todos.current).toEqual([]);
  });

  test('throws in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => testAsBrowser()).toThrow('throws when NODE_ENV is "production"');
  });
});
