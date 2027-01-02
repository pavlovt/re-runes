// resource: a fetch that follows state, with loading and error, lazy and abortable.
import vm from 'node:vm';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { computed, effect, getAbortSignal, signal } from '../src/graph';
import { inComponent } from '../src/guard';
import { setHydrating } from '../src/hydration';
import { proxy, proxyVersion, setRenderCheck } from '../src/proxy';
import { Resource, resource, type ResourceContext, type ResourceLoadOptions } from '../src/reactivity';

/** Runs `read` in an effect and records what it gave, each time. */
function watching<T>(read: () => T): { seen: T[]; stop: () => void } {
  const seen: T[] = [];
  const stop = effect(() => void seen.push(read()));
  return { seen, stop };
}

/** A request that the test answers when it likes. */
interface Request<A> {
  arg: A;
  signal: AbortSignal;
  resolve: (value: string) => void;
  reject: (error: unknown) => void;
}

function backend<A = void>() {
  const requests: Request<A>[] = [];
  const fetcher = (arg: A, context?: ResourceContext) =>
    new Promise<string>((resolve, reject) => {
      requests.push({ arg, signal: context!.signal, resolve, reject });
    });
  return { requests, fetcher, last: () => requests[requests.length - 1]! };
}

/** The cache key of a source value, as `dehydrate()` shows it for an answer that was written. */
function keyOfSource(value: unknown, make: typeof resource = resource): string {
  const data = make(() => value, backend<unknown>().fetcher);
  data.set('');
  return data.dehydrate()!.key;
}

/** Lets the answers that were given reach the resource. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('resource', () => {
  beforeEach(() => {
    vi.stubGlobal('document', {});
  });
  afterEach(() => {
    setHydrating(false);
    vi.unstubAllGlobals();
  });

  describe('with a source', () => {
    test('is lazy: nothing is fetched until something reads it', () => {
      const api = backend<number>();
      const data = resource(() => 1, api.fetcher);
      expect(api.requests).toHaveLength(0);
      // Read where nothing follows it: still nothing.
      expect(data.current).toBeUndefined();
      expect(data.loading).toBe(true);
      expect(api.requests).toHaveLength(0);

      const { stop } = watching(() => data.current);
      expect(api.requests).toHaveLength(1);
      stop();
    });

    test('gives the source to the fetcher, and shows loading, then the data', async () => {
      const api = backend<string>();
      const id = signal('a');
      const data = resource(() => id.get(), api.fetcher);
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      expect(api.last().arg).toBe('a');
      expect(seen).toEqual([[undefined, true]]);

      api.last().resolve('A');
      await settle();
      expect(seen.at(-1)).toEqual(['A', false]);
      expect(data.error).toBeUndefined();
      stop();
    });

    test('follows only the source, not what the fetcher reads', async () => {
      const api = backend<string>();
      const id = signal('a');
      const other = signal(0);
      const data = resource(
        () => id.get(),
        (arg, context) => {
          other.get();
          return api.fetcher(arg, context);
        },
      );
      const { stop } = watching(() => data.current);
      other.set(1);
      expect(api.requests).toHaveLength(1);
      id.set('b');
      expect(api.requests).toHaveLength(2);
      expect(api.last().arg).toBe('b');
      stop();
    });

    test('a change of source aborts the running request', async () => {
      const api = backend<string>();
      const id = signal('a');
      const data = resource(() => id.get(), api.fetcher);
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      const first = api.last();
      id.set('b');
      expect(first.signal.aborted).toBe(true);
      expect(api.last().signal.aborted).toBe(false);
      // The loading state continues from one request to the next.
      expect(seen.at(-1)).toEqual([undefined, true]);
      api.last().resolve('B');
      await settle();
      expect(seen.at(-1)).toEqual(['B', false]);
      stop();
    });

    test('the last reader to go aborts the running request', async () => {
      const api = backend<number>();
      const data = resource(() => 1, api.fetcher);
      const a = watching(() => data.current);
      const b = watching(() => data.current);
      expect(api.requests).toHaveLength(1);
      a.stop();
      expect(api.last().signal.aborted).toBe(false);
      b.stop();
      await settle();
      expect(api.last().signal.aborted).toBe(true);

      // A late answer is dropped, and a new reader starts again.
      api.requests[0]!.resolve('late');
      await settle();
      expect(data.current).toBeUndefined();
      const c = watching(() => data.current);
      expect(api.requests).toHaveLength(2);
      c.stop();
    });

    test('keeps only the newest answer, even when the fetcher ignores the signal', async () => {
      const api = backend<string>();
      const id = signal('a');
      const data = resource(() => id.get(), api.fetcher);
      const { seen, stop } = watching(() => data.current);
      id.set('b');
      const [first, second] = api.requests;
      second!.resolve('B');
      await settle();
      first!.resolve('A');
      await settle();
      expect(data.current).toBe('B');
      expect(seen.at(-1)).toBe('B');
      stop();
    });

    test('an old failure arriving late is dropped too', async () => {
      const api = backend<string>();
      const id = signal('a');
      const data = resource(() => id.get(), api.fetcher);
      const { stop } = watching(() => data.current);
      id.set('b');
      api.requests[1]!.resolve('B');
      await settle();
      api.requests[0]!.reject(new Error('old'));
      await settle();
      expect(data.error).toBeUndefined();
      expect(data.current).toBe('B');
      stop();
    });

    test('a source that gives undefined, null or false is idle', async () => {
      const api = backend<string>();
      const id = signal<string | undefined | null | false>(undefined);
      const data = resource(() => id.get(), api.fetcher);
      expect(data.loading).toBe(false);
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      expect(api.requests).toHaveLength(0);
      expect(seen).toEqual([[undefined, false]]);

      id.set('x');
      expect(api.last().arg).toBe('x');
      expect(seen.at(-1)).toEqual([undefined, true]);
      api.last().resolve('X');
      await settle();
      expect(seen.at(-1)).toEqual(['X', false]);

      for (const idle of [null, false, undefined] as const) {
        const before = api.requests.length;
        id.set(idle);
        expect(api.requests).toHaveLength(before);
        // Nothing to show for no source, and nothing is loading.
        expect(seen.at(-1)).toEqual([undefined, false]);
        id.set('x');
        // The cached answer shows at once, and is fetched again behind it.
        expect(seen.at(-1)).toEqual(['X', true]);
        api.last().resolve('X');
        await settle();
      }
      stop();
    });

    test('an idle source aborts the request that was running', () => {
      const api = backend<string>();
      const id = signal<string | undefined>('a');
      const data = resource(() => id.get(), api.fetcher);
      const { stop } = watching(() => data.loading);
      const first = api.last();
      id.set(undefined);
      expect(first.signal.aborted).toBe(true);
      expect(data.loading).toBe(false);
      stop();
    });

    test('a failed fetch sets error and keeps the data; a later success clears it', async () => {
      const api = backend<string>();
      const id = signal('a');
      const data = resource(() => id.get(), api.fetcher);
      const { seen, stop } = watching(() => [data.current, data.error, data.loading] as const);
      api.last().resolve('A');
      await settle();

      const boom = new Error('boom');
      const refetched = data.refetch();
      expect(data.loading).toBe(true);
      api.last().reject(boom);
      await refetched;
      expect(seen.at(-1)).toEqual(['A', boom, false]);

      void data.refetch();
      api.last().resolve('A2');
      await settle();
      expect(seen.at(-1)).toEqual(['A2', undefined, false]);
      stop();
    });

    test('an error before any data gives error and no data, and reading never throws', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher);
      const { stop } = watching(() => data.current);
      api.last().reject(new Error('nope'));
      await settle();
      expect(data.current).toBeUndefined();
      expect(data.error).toEqual(new Error('nope'));
      expect(data.loading).toBe(false);
      stop();
    });

    test('a rejection with undefined is an Error that names the resource; any other value is the error as it is', async () => {
      const api = backend<number>();
      const data = resource(() => 1, api.fetcher, { name: 'things' });
      const { stop } = watching(() => data.current);
      api.last().reject(undefined);
      await settle();
      expect(data.loading).toBe(false);
      expect(data.error).toBeInstanceOf(Error);
      expect((data.error as Error).message).toContain('things');
      for (const raw of [null, 0, '', false]) {
        void data.refetch();
        api.last().reject(raw);
        await settle();
        expect(data.error).toBe(raw);
      }
      stop();
    });

    test('a fetcher that throws at once is an error, not an exception', async () => {
      const data = resource(
        () => 1,
        () => {
          throw new Error('sync');
        },
      );
      const { stop } = watching(() => data.error);
      await settle();
      expect(data.error).toEqual(new Error('sync'));
      expect(data.loading).toBe(false);
      stop();
    });

    test('a source that throws is an error too', async () => {
      const data = resource<number, string>(
        () => {
          throw new Error('source');
        },
        (n) => Promise.resolve(String(n)),
      );
      const { stop } = watching(() => data.error);
      await settle();
      expect(data.error).toEqual(new Error('source'));
      stop();
    });

    test('an abort that the resource did not cause is an error like another', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher);
      const { stop } = watching(() => data.current);
      const aborted = new DOMException('timeout', 'AbortError');
      api.last().reject(aborted);
      await settle();
      expect(data.error).toBe(aborted);
      expect(data.loading).toBe(false);
      stop();
    });

    test('its own aborts are not errors', async () => {
      const api = backend<string>();
      const id = signal('a');
      const data = resource(() => id.get(), (arg, context) => {
        const request = api.fetcher(arg, context!);
        context!.signal.addEventListener('abort', () => api.requests[0]!.reject(new DOMException('x', 'AbortError')));
        return request;
      });
      const { stop } = watching(() => data.error);
      id.set('b');
      await settle();
      expect(data.error).toBeUndefined();
      stop();
    });

    test('refetch fetches again for the source as it is, and gives a promise that ends with it', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher);
      const { seen, stop } = watching(() => data.current);
      api.last().resolve('1');
      await settle();

      let done = false;
      const refetched = data.refetch().then(() => (done = true));
      expect(api.requests).toHaveLength(2);
      expect(api.last().arg).toBe('a');
      await settle();
      expect(done).toBe(false);
      api.last().resolve('2');
      await refetched;
      expect(done).toBe(true);
      expect(seen.at(-1)).toBe('2');
      stop();
    });

    test('refetch replaces a running request', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher);
      const { stop } = watching(() => data.current);
      const first = api.last();
      void data.refetch();
      expect(first.signal.aborted).toBe(true);
      first.resolve('old');
      api.last().resolve('new');
      await settle();
      expect(data.current).toBe('new');
      stop();
    });

    test('set writes current, and readers see it', () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher);
      const { seen, stop } = watching(() => data.current);
      data.set('mine');
      expect(seen).toEqual([undefined, 'mine']);
      expect(data.current).toBe('mine');
      stop();
    });

    test('current is held as it is, not proxied', async () => {
      const item = { n: 1 };
      const data = resource(
        () => 'a',
        () => Promise.resolve(item),
      );
      const { stop } = watching(() => data.current);
      await settle();
      expect(data.current).toBe(item);
      stop();
    });

    test('initial is current until the first answer', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher, { initial: 'first' });
      const { seen, stop } = watching(() => data.current);
      expect(seen).toEqual(['first']);
      api.last().resolve('A');
      await settle();
      expect(seen).toEqual(['first', 'A']);
      stop();
    });

    test('reading it the first time writes no state', () => {
      const api = backend<string>();
      for (const make of [
        () => resource(() => 'a', api.fetcher),
        () => resource((): string | undefined => undefined, api.fetcher),
        () => resource((context) => api.fetcher('x', context)),
      ]) {
        const data = make();
        const version = proxyVersion(data)!;
        const before = version.peek();
        const { stop } = watching(() => [data.current, data.loading, data.error]);
        expect(version.peek()).toBe(before);
        stop();
      }
    });

    test('starting again after the last reader went fetches again and shows loading', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher);
      const first = watching(() => data.current);
      api.last().resolve('A');
      await settle();
      first.stop();
      await settle();

      const second = watching(() => [data.current, data.loading] as const);
      expect(api.requests).toHaveLength(2);
      // Kept data shows while it loads again.
      expect(second.seen.at(-1)).toEqual(['A', true]);
      api.last().resolve('B');
      await settle();
      expect(second.seen.at(-1)).toEqual(['B', false]);
      second.stop();
    });

    test('is state: render gets a new view after a change', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher);
      const version = proxyVersion(data)!;
      const { stop } = watching(() => data.current);
      const before = version.peek();
      api.last().resolve('A');
      await settle();
      expect(version.peek()).toBeGreaterThan(before);
      stop();
    });
  });

  describe('with a fetcher alone', () => {
    test('is lazy, and fetches once for a fetcher with no state', async () => {
      const api = backend();
      const data = resource((context) => api.fetcher(undefined, context));
      expect(api.requests).toHaveLength(0);
      expect(data.loading).toBe(true);
      const { stop } = watching(() => data.current);
      expect(api.requests).toHaveLength(1);
      stop();
      await settle();
      expect(api.last().signal.aborted).toBe(true);
    });

    test('does not follow the state that the fetcher reads, and warns once in development, naming it', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const api = backend<number>();
      const page = signal(1);
      const data = resource((context) => api.fetcher(page.get(), context), { name: 'pages' });
      const { stop } = watching(() => data.current);
      expect(api.requests).toHaveLength(1);
      expect(api.last().arg).toBe(1);

      page.set(2);
      expect(api.requests).toHaveLength(1);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]![0])).toContain('pages');
      expect(String(warn.mock.calls[0]![0])).toContain('source');

      void data.refetch();
      expect(api.last().arg).toBe(2);
      expect(warn).toHaveBeenCalledTimes(1);
      stop();
      warn.mockRestore();
    });

    test('with initial and a staleTime, a change of that state fetches nothing', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const api = backend<number>();
      const page = signal(1);
      const data = resource((context) => api.fetcher(page.get(), context), { initial: 'seed', staleTime: 60_000 });
      const { stop } = watching(() => data.current);
      expect(api.requests).toHaveLength(0);
      page.set(2);
      expect(api.requests).toHaveLength(0);
      void data.refetch();
      expect(api.last().arg).toBe(2);
      expect(warn).toHaveBeenCalledTimes(1);
      stop();
      warn.mockRestore();
    });

    test('with hydrate, a change of that state fetches nothing', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const api = backend<number>();
      const page = signal(1);
      const data = resource((context) => api.fetcher(page.get(), context), {
        hydrate: { key: '', data: 'server' },
        staleTime: 60_000,
      });
      const { stop } = watching(() => data.current);
      expect(data.current).toBe('server');
      expect(api.requests).toHaveLength(0);
      page.set(2);
      expect(api.requests).toHaveLength(0);
      void data.refetch();
      expect(api.last().arg).toBe(2);
      expect(warn).toHaveBeenCalledTimes(1);
      stop();
      warn.mockRestore();
    });

    test('a reader that leaves and comes back within staleTime shows the answer, and a change still fetches nothing', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const api = backend<number>();
      const page = signal(1);
      const data = resource((context) => api.fetcher(page.get(), context), { staleTime: 60_000 });
      const first = watching(() => data.current);
      expect(api.last().arg).toBe(1);
      api.last().resolve('one');
      await settle();
      page.set(2);
      expect(api.requests).toHaveLength(1);
      first.stop();
      await settle();

      const second = watching(() => data.current);
      expect(api.requests).toHaveLength(1);
      expect(second.seen.at(-1)).toBe('one');
      page.set(3);
      expect(api.requests).toHaveLength(1);
      void data.refetch();
      expect(api.last().arg).toBe(3);
      second.stop();
      warn.mockRestore();
    });

    test('a fetcher that reads no state is not warned about', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const api = backend();
      const data = resource((context) => api.fetcher(undefined, context));
      const { stop } = watching(() => data.current);
      api.last().resolve('1');
      await settle();
      void data.refetch();
      expect(api.requests).toHaveLength(2);
      expect(warn).not.toHaveBeenCalled();
      stop();
      warn.mockRestore();
    });

    test('getAbortSignal() in a fetcher alone is an error: use the signal of the context', async () => {
      const data = resource(() => {
        getAbortSignal();
        return Promise.resolve('x');
      });
      const { stop } = watching(() => data.current);
      await settle();
      expect(data.error).toBeInstanceOf(Error);
      expect((data.error as Error).message).toMatch(/getAbortSignal/);
      stop();
    });

    test('takes options as the second argument', () => {
      const data = resource(() => new Promise<string>(() => {}), { initial: 'first' });
      expect(data.current).toBe('first');
    });

    test('refetch fetches again without the effect', async () => {
      const api = backend();
      const data = resource((context) => api.fetcher(undefined, context));
      const { stop } = watching(() => data.current);
      api.last().resolve('1');
      await settle();
      const done = data.refetch();
      expect(api.requests).toHaveLength(2);
      api.last().resolve('2');
      await done;
      expect(data.current).toBe('2');
      stop();
    });
  });

  describe('on the server and while hydrating', () => {
    test('never fetches on the server, and is initial and loading', async () => {
      vi.unstubAllGlobals();
      const api = backend<number>();
      const data = resource(() => 1, api.fetcher, { initial: 'seed' });
      const { seen, stop } = watching(() => [data.current, data.loading, data.error] as const);
      expect(api.requests).toHaveLength(0);
      expect(seen).toEqual([['seed', true, undefined]]);
      await data.refetch();
      expect(api.requests).toHaveLength(0);
      stop();
    });

    test('an idle source is not loading on the server', () => {
      vi.unstubAllGlobals();
      const data = resource(() => undefined as string | undefined, backend<string>().fetcher);
      expect(data.loading).toBe(false);
    });

    test('gives initial and loading while hydrating, then the real values', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher, { initial: 'seed' });
      setHydrating(true);
      const first = watching(() => [data.current, data.loading] as const);
      expect(first.seen).toEqual([['seed', true]]);
      // The answer arrives before hydration is over: it is not shown yet.
      api.last().resolve('A');
      await settle();
      expect(data.current).toBe('seed');
      expect(data.loading).toBe(true);

      setHydrating(false);
      // Something that attaches after hydration tells the ones that stood in.
      const second = watching(() => data.current);
      expect(first.seen.at(-1)).toEqual(['A', false]);
      expect(second.seen.at(-1)).toBe('A');
      first.stop();
      second.stop();
    });
  });

  describe('what a change of source leaves', () => {
    test('shows the new source with no data and no error, not the old one', async () => {
      const api = backend<string>();
      const id = signal('a');
      const data = resource(() => id.get(), api.fetcher);
      const { seen, stop } = watching(() => [data.current, data.error, data.loading] as const);
      api.last().reject(new Error('a failed'));
      await settle();
      expect(seen.at(-1)![1]).toEqual(new Error('a failed'));
      id.set('b');
      expect(seen.at(-1)).toEqual([undefined, undefined, true]);
      api.last().resolve('B');
      await settle();
      expect(seen.at(-1)).toEqual(['B', undefined, false]);
      id.set('c');
      expect(seen.at(-1)).toEqual([undefined, undefined, true]);
      stop();
    });

    test('refetch for the same source keeps the data while it loads', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher);
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      api.last().resolve('A');
      await settle();
      void data.refetch();
      expect(seen.at(-1)).toEqual(['A', true]);
      stop();
    });

    test('the same value again does not fetch again', () => {
      const api = backend<number>();
      const user = signal({ id: 1 });
      const noise = signal(0);
      const data = resource(() => user.get().id, api.fetcher);
      const other = backend<unknown>();
      const deep = resource(() => {
        noise.get();
        return { page: 1, filter: { open: true } };
      }, other.fetcher);
      const a = watching(() => data.current);
      const b = watching(() => deep.current);
      expect(api.requests).toHaveLength(1);
      expect(other.requests).toHaveLength(1);
      user.set({ id: 1 });
      noise.set(1);
      expect(api.requests).toHaveLength(1);
      expect(other.requests).toHaveLength(1);
      expect(api.requests.concat(other.requests as never).every((r) => !r.signal.aborted)).toBe(true);
      a.stop();
      b.stop();
    });

    test('follows deep changes of the object that the source gives', () => {
      const api = backend<{ page: number }>();
      const query = proxy({ page: 1 });
      const data = resource(() => query, api.fetcher);
      const { stop } = watching(() => data.current);
      query.page = 2;
      expect(api.requests).toHaveLength(2);
      expect(api.last().arg.page).toBe(2);
      stop();
    });
  });

  describe('the readers', () => {
    test('one reader handing over to another in the same task keeps the request', async () => {
      const api = backend<number>();
      const data = resource(() => 1, api.fetcher);
      const first = watching(() => data.current);
      first.stop();
      const second = watching(() => data.current);
      await settle();
      expect(api.requests).toHaveLength(1);
      expect(api.last().signal.aborted).toBe(false);
      api.last().resolve('x');
      await settle();
      expect(data.current).toBe('x');
      second.stop();
      await settle();
      // Answered before: nothing was running to abort.
      expect(api.last().signal.aborted).toBe(false);
      expect(data.current).toBe('x');
    });

    test('one version: a reader of current alone runs again when only loading changes; a computed of current does not', async () => {
      const api = backend<number>();
      const data = resource(() => 1, api.fetcher);
      let plain = 0;
      let derived = 0;
      const view = computed(() => data.current);
      const a = effect(() => {
        data.current;
        plain++;
      });
      const b = effect(() => {
        view.get();
        derived++;
      });
      api.last().resolve('A');
      await settle();
      void data.refetch();
      api.last().resolve('A');
      await settle();
      expect([plain, derived]).toEqual([4, 2]);
      a();
      b();
    });

    test('the last one going leaves loading as it was, and aborts', async () => {
      const api = backend<number>();
      const data = resource(() => 1, api.fetcher);
      const { stop } = watching(() => data.current);
      stop();
      await settle();
      expect(api.last().signal.aborted).toBe(true);
      expect(data.loading).toBe(true);
    });

    test('set drops the running request', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher);
      const { seen, stop } = watching(() => [data.current, data.loading, data.error] as const);
      const running = api.last();
      data.set('mine');
      expect(running.signal.aborted).toBe(true);
      expect(seen.at(-1)).toEqual(['mine', false, undefined]);
      running.resolve('late');
      await settle();
      expect(data.current).toBe('mine');
      stop();
    });

    test('set clears an error', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher);
      const { stop } = watching(() => data.current);
      api.last().reject(new Error('x'));
      await settle();
      data.set('fixed');
      expect(data.error).toBeUndefined();
      stop();
    });
  });

  describe('the cache', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    const flush = () => vi.advanceTimersByTimeAsync(0);

    test('going back to an earlier source shows its data in the same render', async () => {
      const api = backend<string>();
      const id = signal('a');
      const data = resource(() => id.get(), api.fetcher);
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      api.last().resolve('A');
      await flush();
      id.set('b');
      api.last().resolve('B');
      await flush();
      seen.length = 0;

      id.set('a');
      // One step, with the old data: no state with `undefined` in between.
      expect(seen).toEqual([['A', true]]);
      api.last().resolve('A2');
      await flush();
      expect(seen.at(-1)).toEqual(['A2', false]);
      stop();
    });

    test('keys are the value as JSON, with the keys in order', async () => {
      const api = backend<unknown>();
      const which = signal(0);
      const data = resource(() => (which.get() === 0 ? { a: 1, b: { c: 2, d: 3 } } : { b: { d: 3, c: 2 }, a: 1 }), api.fetcher);
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      api.last().resolve('X');
      await flush();
      which.set(1);
      // The same key: nothing moved, nothing fetched.
      expect(api.requests).toHaveLength(1);
      expect(seen.at(-1)).toEqual(['X', false]);
      stop();
    });

    test('a source value that cannot be turned into JSON throws, naming the resource', () => {
      const api = backend<unknown>();
      expect(() => resource(() => ({ n: 1n }), api.fetcher, { name: 'todos' })).toThrow(/todos/);
      const circular: Record<string, unknown> = {};
      circular.self = circular;
      expect(() => resource(() => circular, api.fetcher)).toThrow(/cannot be turned into JSON/);
    });

    test('staleTime: a fresh answer is shown without fetching, a stale one is fetched behind', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher, { staleTime: 1000 });
      const first = watching(() => data.current);
      api.last().resolve('A');
      await flush();
      first.stop();
      await flush();

      await vi.advanceTimersByTimeAsync(500);
      const second = watching(() => [data.current, data.loading] as const);
      expect(api.requests).toHaveLength(1);
      expect(second.seen).toEqual([['A', false]]);
      second.stop();
      await flush();

      await vi.advanceTimersByTimeAsync(600);
      const third = watching(() => [data.current, data.loading] as const);
      expect(api.requests).toHaveLength(2);
      expect(third.seen).toEqual([['A', true]]);
      third.stop();
    });

    test('staleTime: Infinity never fetches again by itself', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher, { staleTime: Infinity });
      const first = watching(() => data.current);
      api.last().resolve('A');
      await flush();
      first.stop();
      await flush();
      await vi.advanceTimersByTimeAsync(10 ** 9);
      const second = watching(() => data.current);
      expect(api.requests).toHaveLength(1);
      second.stop();
    });

    test('initial counts as a fresh answer for the first source value', async () => {
      const api = backend<string>();
      const fresh = resource(() => 'a', api.fetcher, { initial: 'seed', staleTime: 1000 });
      expect(fresh.loading).toBe(false);
      const one = watching(() => [fresh.current, fresh.loading] as const);
      expect(api.requests).toHaveLength(0);
      expect(one.seen).toEqual([['seed', false]]);
      one.stop();
      await flush();
      await vi.advanceTimersByTimeAsync(1001);
      const two = watching(() => fresh.current);
      expect(api.requests).toHaveLength(1);
      two.stop();

      // With the default staleTime it is fetched, as before.
      const stale = resource(() => 'a', api.fetcher, { initial: 'seed' });
      expect(stale.loading).toBe(true);
      const three = watching(() => stale.current);
      expect(api.requests).toHaveLength(2);
      three.stop();
    });

    test('initial is not the answer for another source value', async () => {
      const api = backend<string>();
      const id = signal('a');
      const data = resource(() => id.get(), api.fetcher, { initial: 'seed', staleTime: Infinity });
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      expect(api.requests).toHaveLength(0);
      id.set('b');
      expect(api.requests).toHaveLength(1);
      expect(seen.at(-1)).toEqual(['seed', true]);
      id.set('a');
      expect(seen.at(-1)).toEqual(['seed', false]);
      expect(api.requests).toHaveLength(1);
      stop();
    });

    test('max: NaN is not a limit, the default of 50 stays', async () => {
      const api = backend<number>();
      const id = signal(0);
      const data = resource(() => id.get(), api.fetcher, { max: NaN, staleTime: Infinity });
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      for (let i = 0; i < 52; i++) {
        id.set(i);
        api.last().resolve(String(i));
        await flush();
      }
      // 0 and 1 were dropped, as with 50; 2 is kept.
      id.set(2);
      expect(seen.at(-1)).toEqual(['2', false]);
      id.set(0);
      expect(seen.at(-1)).toEqual([undefined, true]);
      stop();
    });

    test('a NaN answer written again is not a change', async () => {
      const data = resource(() => 1, async () => NaN);
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      await flush();
      expect(seen.at(-1)).toEqual([NaN, false]);
      const runs = seen.length;
      data.set(NaN);
      expect(seen).toHaveLength(runs);
      stop();
    });

    test('max: the least recently used source values are dropped first', async () => {
      const api = backend<string>();
      const id = signal('a');
      const data = resource(() => id.get(), api.fetcher, { max: 2, staleTime: Infinity });
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      for (const key of ['a', 'b', 'c']) {
        id.set(key);
        api.last().resolve(key.toUpperCase());
        await flush();
      }
      // a was dropped when c came; b and c are kept.
      id.set('b');
      expect(seen.at(-1)).toEqual(['B', false]);
      id.set('a');
      expect(seen.at(-1)).toEqual([undefined, true]);
      api.last().resolve('A');
      await flush();
      // a came in and took the place of c, which was used least recently (b was shown after it).
      id.set('b');
      expect(seen.at(-1)).toEqual(['B', false]);
      id.set('c');
      expect(seen.at(-1)).toEqual([undefined, true]);
      stop();
    });

    test('keepPrevious shows the previous data while the new source loads', async () => {
      const api = backend<string>();
      const id = signal('a');
      const kept = resource(() => id.get(), api.fetcher, { keepPrevious: true });
      const { seen, stop } = watching(() => [kept.current, kept.loading] as const);
      api.last().resolve('A');
      await flush();
      id.set('b');
      expect(seen.at(-1)).toEqual(['A', true]);
      api.last().resolve('B');
      await flush();
      expect(seen.at(-1)).toEqual(['B', false]);
      stop();
    });

    test('invalidate fetches the current source again if something reads it', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher, { staleTime: Infinity });
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      api.last().resolve('A');
      await flush();
      const done = data.invalidate();
      expect(seen.at(-1)).toEqual(['A', true]);
      // Sent once what called it has ended.
      expect(api.requests).toHaveLength(1);
      await Promise.resolve();
      expect(api.requests).toHaveLength(2);
      api.last().resolve('A2');
      await done;
      expect(seen.at(-1)).toEqual(['A2', false]);
      stop();
    });

    test('invalidate with no reader marks every answer stale', async () => {
      const api = backend<string>();
      const id = signal('a');
      const data = resource(() => id.get(), api.fetcher, { staleTime: Infinity });
      const first = watching(() => data.current);
      api.last().resolve('A');
      await flush();
      id.set('b');
      api.last().resolve('B');
      await flush();
      first.stop();
      await flush();

      await data.invalidate();
      expect(api.requests).toHaveLength(2);
      const second = watching(() => [data.current, data.loading] as const);
      expect(api.requests).toHaveLength(3);
      expect(second.seen).toEqual([['B', true]]);
      // The earlier one is stale as well.
      id.set('a');
      expect(api.requests).toHaveLength(4);
      expect(second.seen.at(-1)).toEqual(['A', true]);
      second.stop();
    });

    test('a failed fetch keeps the answer in the cache', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher, { staleTime: Infinity });
      const first = watching(() => data.current);
      api.last().resolve('A');
      await flush();
      const again = data.refetch();
      api.last().reject(new Error('down'));
      await again;
      expect(data.current).toBe('A');
      expect(data.error).toEqual(new Error('down'));
      first.stop();
      await flush();
      const second = watching(() => [data.current, data.loading] as const);
      expect(second.seen).toEqual([['A', false]]);
      second.stop();
    });

    test('one request per source value: a start while it runs joins it', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher);
      const first = watching(() => data.current);
      first.stop();
      await flush();
      expect(api.last().signal.aborted).toBe(true);
      const second = watching(() => data.current);
      const third = watching(() => data.current);
      expect(api.requests).toHaveLength(2);
      second.stop();
      third.stop();
    });

    describe('refetchOnFocus', () => {
      let handlers: Map<string, Set<() => void>>;
      let hidden: boolean;
      const fire = (type: string) => handlers.get(type)?.forEach((fn) => fn());
      beforeEach(() => {
        handlers = new Map();
        hidden = false;
        const target = {
          addEventListener: (type: string, fn: () => void) => {
            if (!handlers.has(type)) handlers.set(type, new Set());
            handlers.get(type)!.add(fn);
          },
          removeEventListener: (type: string, fn: () => void) => handlers.get(type)?.delete(fn),
        };
        vi.stubGlobal('document', {
          ...target,
          get visibilityState() {
            return hidden ? 'hidden' : 'visible';
          },
        });
        vi.stubGlobal('window', target);
      });

      const size = () => [...handlers.values()].reduce((sum, set) => sum + set.size, 0);

      test('fetches again when the tab is shown, if the answer is stale', async () => {
        const api = backend<string>();
        const data = resource(() => 'a', api.fetcher, { refetchOnFocus: true, staleTime: 1000 });
        const { seen, stop } = watching(() => [data.current, data.loading] as const);
        api.last().resolve('A');
        await flush();

        fire('visibilitychange');
        expect(api.requests).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(1001);
        hidden = true;
        fire('visibilitychange');
        expect(api.requests).toHaveLength(1);
        hidden = false;
        fire('visibilitychange');
        expect(api.requests).toHaveLength(2);
        expect(seen.at(-1)).toEqual(['A', true]);
        // One request per value: another event joins it.
        fire('online');
        expect(api.requests).toHaveLength(2);
        api.last().resolve('A2');
        await flush();

        await vi.advanceTimersByTimeAsync(1001);
        fire('online');
        expect(api.requests).toHaveLength(3);
        stop();
      });

      test('listens only while something reads it, and not without the option', async () => {
        const api = backend<string>();
        const data = resource(() => 'a', api.fetcher, { refetchOnFocus: true });
        expect(size()).toBe(0);
        const { stop } = watching(() => data.current);
        expect(size()).toBe(2);
        stop();
        await flush();
        expect(size()).toBe(0);

        const plain = resource(() => 'a', api.fetcher);
        const other = watching(() => plain.current);
        expect(size()).toBe(0);
        other.stop();
      });

      // D-46: two ported apps had the focus off and the return of the network on.
      test('refetchOnReconnect alone fetches when the network returns, and not for the focus', async () => {
        const api = backend<string>();
        const data = resource(() => 'a', api.fetcher, { refetchOnReconnect: true, staleTime: 1000 });
        expect(size()).toBe(0);
        const { stop } = watching(() => data.current);
        expect([...handlers].filter(([, set]) => set.size).map(([type]) => type)).toEqual(['online']);
        api.last().resolve('A');
        await flush();
        fire('online');
        expect(api.requests).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(1001);
        fire('visibilitychange');
        expect(api.requests).toHaveLength(1);
        fire('online');
        expect(api.requests).toHaveLength(2);
        stop();
        await flush();
        expect(size()).toBe(0);
      });

      test('refetchOnFocus implies refetchOnReconnect, unless that is given as false', () => {
        const listens = (options: { refetchOnFocus?: boolean; refetchOnReconnect?: boolean }) => {
          handlers.clear();
          const data = resource(() => 'a', backend<string>().fetcher, options);
          watching(() => data.current);
          return [...handlers.keys()].sort();
        };
        expect(listens({ refetchOnFocus: true })).toEqual(['online', 'visibilitychange']);
        expect(listens({ refetchOnFocus: true, refetchOnReconnect: undefined })).toEqual(['online', 'visibilitychange']);
        expect(listens({ refetchOnFocus: true, refetchOnReconnect: false })).toEqual(['visibilitychange']);
        expect(listens({ refetchOnFocus: false, refetchOnReconnect: true })).toEqual(['online']);
        expect(listens({ refetchOnReconnect: false })).toEqual([]);
      });
    });
  });

  describe('load, dehydrate and hydrate', () => {
    test('load fetches on the server, and the answer is what reading gives there', async () => {
      vi.unstubAllGlobals();
      const api = backend<number>();
      const data = resource(() => 1, api.fetcher, { initial: 'seed' });
      expect(data.current).toBe('seed');
      expect(data.loading).toBe(true);

      const loaded = data.load();
      expect(api.requests).toHaveLength(1);
      expect(api.last().arg).toBe(1);
      api.last().resolve('one');
      await expect(loaded).resolves.toBe('one');
      expect(data.current).toBe('one');
      expect(data.loading).toBe(false);
      expect(data.error).toBeUndefined();
      // Reading itself still fetches nothing.
      const { stop } = watching(() => data.current);
      expect(api.requests).toHaveLength(1);
      stop();
    });

    test('load gives undefined for an idle source, and never rejects', async () => {
      vi.unstubAllGlobals();
      const api = backend<string>();
      const idle = resource(() => undefined as string | undefined, api.fetcher);
      await expect(idle.load()).resolves.toBeUndefined();
      expect(api.requests).toHaveLength(0);

      const failing = resource(() => 'a', api.fetcher);
      const loaded = failing.load();
      api.last().reject(new Error('down'));
      await expect(loaded).resolves.toBeUndefined();
      // On the server what is shown has no error; the real one is kept.
      expect(failing.dehydrate()).toBeUndefined();
    });

    // A-2 of the audit of 0.17.1: a loader could not tell a failed request from an idle source.
    test('load({ throw: true }) rejects with what the request threw, on the server', async () => {
      vi.unstubAllGlobals();
      const api = backend<string>();
      const failing = resource(() => 'a', api.fetcher);
      const down = new Error('down');
      const loaded = failing.load({ throw: true });
      api.last().reject(down);
      await expect(loaded).rejects.toBe(down);
      // What is shown is still the fallback, as the browser shows it while it hydrates.
      expect(failing.error).toBeUndefined();
      expect(failing.dehydrate()).toBeUndefined();

      // It gives the data when the request succeeds, and undefined for an idle source.
      const again = failing.load({ throw: true });
      api.last().resolve('one');
      await expect(again).resolves.toBe('one');
      const idle = resource(() => undefined as string | undefined, api.fetcher);
      await expect(idle.load({ throw: true })).resolves.toBeUndefined();

      // A rejection with `undefined` is an Error that says so.
      const empty = resource(() => 'b', api.fetcher);
      const none = empty.load({ throw: true });
      api.last().reject(undefined);
      await expect(none).rejects.toBeInstanceOf(Error);
    });

    // C-12 of the Chartbrew port: a sign-out while a load ran gave `undefined`, or the next user's answer.
    test('a load that clear() cuts off rejects, and takes no later answer', async () => {
      const api = backend<string>();
      // Nothing reads this one: `clear()` starts no other request.
      const unread = resource(() => 'a', api.fetcher);
      const cut = unread.load({ throw: true });
      const plain = unread.load();
      unread.clear();
      // Its fetcher does not listen to the abort, and answers late.
      for (const request of api.requests) request.resolve('of the user who left');
      await expect(cut).rejects.toMatchObject({ name: 'AbortError' });
      await expect(plain).resolves.toBeUndefined();

      // This one is read: `clear()` asks again, for whoever is there now.
      const read = resource(() => 'b', api.fetcher);
      const { stop } = watching(() => read.current);
      const before = read.load({ throw: true });
      const quiet = read.load();
      const old = api.requests.length - 1;
      read.clear();
      await Promise.resolve();
      const after = read.load({ throw: true });
      for (const request of api.requests.slice(0, old + 1)) request.resolve('of the user who left');
      api.last().resolve('of the next user');
      await expect(before).rejects.toMatchObject({ name: 'AbortError' });
      await expect(quiet).resolves.toBeUndefined();
      await expect(after).resolves.toBe('of the next user');
      stop();
    });

    test('load({ throw: true }) rejects in the browser too, and with the outcome of the newest request', async () => {
      const api = backend<number>();
      const data = resource(() => 1, api.fetcher);
      const first = data.load({ throw: true });
      const second = data.load({ throw: true });
      const plain = data.load();
      expect(api.requests).toHaveLength(3);
      api.requests[0]!.resolve('old');
      api.requests[1]!.resolve('older');
      await settle();
      const down = new Error('down');
      api.requests[2]!.reject(down);
      await expect(first).rejects.toBe(down);
      await expect(second).rejects.toBe(down);
      await expect(plain).resolves.toBeUndefined();
      expect(data.error).toBe(down);
    });

    test('a load that a later one replaced gives the newest answer', async () => {
      vi.unstubAllGlobals();
      const api = backend<number>();
      const data = resource(() => 1, api.fetcher);
      const first = data.load();
      const second = data.load();
      expect(api.requests).toHaveLength(2);
      api.requests[0]!.resolve('old');
      await settle();
      api.requests[1]!.resolve('new');
      await expect(first).resolves.toBe('new');
      await expect(second).resolves.toBe('new');

      // The newest one failed: both give undefined.
      const third = data.load();
      const fourth = data.load();
      api.requests[2]!.resolve('old');
      await settle();
      api.requests[3]!.reject(new Error('down'));
      await expect(third).resolves.toBeUndefined();
      await expect(fourth).resolves.toBeUndefined();
    });

    test('set while a load runs: the load gives the value that was set', async () => {
      vi.unstubAllGlobals();
      const api = backend<number>();
      const data = resource(() => 1, api.fetcher);
      const loaded = data.load();
      data.set('S');
      api.requests[0]!.resolve('late');
      await expect(loaded).resolves.toBe('S');
    });

    test('load still ends when clear cancels its request', async () => {
      const api = backend<number>();
      const data = resource(() => 1, api.fetcher);
      const loaded = data.load();
      data.clear();
      api.requests[0]!.resolve('late');
      await expect(loaded).resolves.toBeUndefined();
    });

    test('load on the client fetches too, and keeps the answer as a cache entry', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher, { staleTime: Infinity });
      const loaded = data.load();
      api.last().resolve('A');
      await expect(loaded).resolves.toBe('A');
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      expect(api.requests).toHaveLength(1);
      expect(seen).toEqual([['A', false]]);
      stop();
    });

    test('dehydrate gives the answer for the current source value as plain data', async () => {
      const api = backend<unknown>();
      const data = resource(() => ({ b: 1, a: 2 }), api.fetcher);
      expect(data.dehydrate()).toBeUndefined();
      const loaded = data.load();
      api.last().resolve('x');
      await loaded;
      expect(data.dehydrate()).toEqual({ key: '{"a":2,"b":1}', data: 'x' });
      expect(JSON.parse(JSON.stringify(data.dehydrate()))).toEqual(data.dehydrate());
      const idle = resource(() => undefined as number | undefined, backend<number>().fetcher);
      expect(idle.dehydrate()).toBeUndefined();
    });

    test('dehydrate gives nothing for an answer that is only initial: the server never fetched', () => {
      vi.unstubAllGlobals();
      const server = resource(() => ({ page: 1 }), backend<unknown>().fetcher, { initial: 'seed' });
      expect(server.dehydrate()).toBeUndefined();
      const hydrate = server.dehydrate();
      // After a set it does.
      server.set('set');
      expect(server.dehydrate()).toEqual({ key: '{"page":1}', data: 'set' });

      // The client of a server that never fetched makes its first request.
      vi.stubGlobal('document', {});
      const api = backend<unknown>();
      const client = resource(() => ({ page: 1 }), api.fetcher, { initial: 'seed', hydrate });
      const { stop } = watching(() => [client.current, client.loading] as const);
      expect(api.requests).toHaveLength(1);
      stop();
    });

    test('dehydrate gives an answer that load fetched, even when initial is given', async () => {
      vi.unstubAllGlobals();
      const api = backend<unknown>();
      const server = resource(() => 1, api.fetcher, { initial: 'seed' });
      const loaded = server.load();
      api.last().resolve('one');
      await loaded;
      expect(server.dehydrate()).toEqual({ key: '1', data: 'one' });
    });

    test('hydrate: shown while hydrating, and no request at the first start, even with staleTime 0', async () => {
      const api = backend<number>();
      const id = signal(7);
      const server = resource(() => id.get(), api.fetcher);
      void server.load();
      api.last().resolve('seven');
      await settle();
      const dehydrated = server.dehydrate()!;
      api.requests.length = 0;

      const client = resource(() => id.get(), api.fetcher, { hydrate: dehydrated });
      setHydrating(true);
      expect([client.current, client.loading, client.error]).toEqual(['seven', false, undefined]);
      setHydrating(false);
      const { seen, stop } = watching(() => [client.current, client.loading] as const);
      expect(api.requests).toHaveLength(0);
      expect(seen.at(-1)).toEqual(['seven', false]);

      // Then it behaves as any other.
      id.set(8);
      expect(api.requests).toHaveLength(1);
      expect(seen.at(-1)).toEqual([undefined, true]);
      api.last().resolve('eight');
      await settle();
      id.set(7);
      // Going back: cached, stale by now (staleTime 0), fetched behind.
      expect(seen.at(-1)).toEqual(['seven', true]);
      expect(api.requests).toHaveLength(2);
      void client.refetch();
      expect(api.requests).toHaveLength(3);
      stop();
    });

    test('hydrate is fresh for one start only: the next start fetches', async () => {
      const api = backend<number>();
      const client = resource(() => 1, api.fetcher, { hydrate: { key: '1', data: 'one' } });
      const first = watching(() => client.current);
      first.stop();
      await settle();
      expect(api.requests).toHaveLength(0);
      const second = watching(() => client.current);
      expect(api.requests).toHaveLength(1);
      second.stop();
    });

    test('hydrate: invalidate fetches', async () => {
      const api = backend<number>();
      const client = resource(() => 1, api.fetcher, { hydrate: { key: '1', data: 'one' }, staleTime: Infinity });
      const { stop } = watching(() => client.current);
      expect(api.requests).toHaveLength(0);
      void client.invalidate();
      await Promise.resolve();
      expect(api.requests).toHaveLength(1);
      stop();
    });

    test('hydrate: with another key it is ignored, and warns in development', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const api = backend<number>();
      const client = resource(() => 1, api.fetcher, { hydrate: { key: '2', data: 'two' }, name: 'todos' });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]![0])).toContain('todos');
      setHydrating(true);
      expect(client.current).toBeUndefined();
      expect(client.loading).toBe(true);
      setHydrating(false);
      const { stop } = watching(() => client.current);
      expect(api.requests).toHaveLength(1);
      stop();
      warn.mockRestore();
    });

    test('on the server, hydrate shows the data as well', () => {
      vi.unstubAllGlobals();
      const api = backend<number>();
      const client = resource(() => 1, api.fetcher, { hydrate: { key: '1', data: 'one' } });
      expect([client.current, client.loading]).toEqual(['one', false]);
    });
  });

  describe('with no reader', () => {
    test('reading shows the source as it is now, not as the last reader left it', async () => {
      vi.useFakeTimers();
      try {
        const api = backend<string>();
        const id = signal('a');
        const data = resource(() => id.get(), api.fetcher, { staleTime: Infinity });
        const first = watching(() => data.current);
        api.last().resolve('A');
        await vi.advanceTimersByTimeAsync(0);
        first.stop();
        await vi.advanceTimersByTimeAsync(0);

        id.set('b');
        expect([data.current, data.loading, data.error]).toEqual([undefined, true, undefined]);
        id.set('a');
        expect([data.current, data.loading, data.error]).toEqual(['A', false, undefined]);
      } finally {
        vi.useRealTimers();
      }
    });

    test('loading and error together: after an error, loading is what the first reader sees', async () => {
      const api = backend<number>();
      const data = resource(() => 1, api.fetcher);
      const first = watching(() => [data.loading, data.error] as const);
      api.last().reject('x');
      await settle();
      expect(first.seen.at(-1)).toEqual([false, 'x']);
      void data.refetch();
      expect(first.seen.at(-1)).toEqual([true, 'x']);
      api.last().reject('y');
      await settle();
      first.stop();
      await settle();
      expect([data.loading, data.error]).toEqual([true, 'y']);
      const second = watching(() => [data.loading, data.error] as const);
      expect(second.seen).toEqual([[true, 'y']]);
      second.stop();
    });

    test('set writes under the key that the source gives now', async () => {
      const api = backend<string>();
      const id = signal('a');
      const data = resource(() => id.get(), api.fetcher, { staleTime: Infinity });
      const first = watching(() => data.current);
      api.last().resolve('A');
      await settle();
      first.stop();
      await settle();

      id.set('b');
      data.set('B');
      expect(data.current).toBe('B');
      id.set('a');
      expect(data.current).toBe('A');
      id.set('b');
      expect(data.current).toBe('B');
    });
  });

  describe('keys', () => {
    test('a Map, a Set and a function cannot be a source value: JSON would drop what they hold', () => {
      const api = backend<unknown>();
      expect(() => resource(() => new Map([['a', 1]]), api.fetcher, { name: 'maps' })).toThrow(/maps.*Map/s);
      expect(() => resource(() => new Set([1]), api.fetcher, { name: 'sets' })).toThrow(/sets.*Set/s);
      expect(() => resource(() => ({ run: () => 1 }), api.fetcher, { name: 'fns' })).toThrow(/fns.*function/s);
      expect(() => resource(() => ({ id: Symbol('a') }), api.fetcher, { name: 'syms' })).toThrow(/syms.*symbol/s);
    });

    test('a RegExp, URLSearchParams, Error or other object with nothing to write cannot be a source value', () => {
      const api = backend<unknown>();
      expect(() => resource(() => ({ q: /a/ }), api.fetcher, { name: 'res' })).toThrow(/res.*RegExp.*regex\.source/s);
      expect(() => resource(() => new URLSearchParams('a=1'), api.fetcher, { name: 'params' })).toThrow(/params.*URLSearchParams.*toString/s);
      expect(() => resource(() => ({ q: new Error('x') }), api.fetcher, { name: 'errs' })).toThrow(/errs.*Error/s);
      expect(() => resource(() => new ArrayBuffer(2), api.fetcher, { name: 'bufs' })).toThrow(/bufs.*an ArrayBuffer/s);
      expect(() => resource(() => new WeakSet(), api.fetcher, { name: 'weak' })).toThrow(/weak.*a WeakSet/s);
      class Hidden {
        #id = 1;
        id() {
          return this.#id;
        }
      }
      expect(() => resource(() => new Hidden(), api.fetcher, { name: 'hidden' })).toThrow(/hidden.*Hidden/s);
    });

    test('what has data to write is still a source value', () => {
      class Point {
        constructor(
          public x: number,
          public y: number,
        ) {}
      }
      class Json {
        toJSON() {
          return 'json';
        }
      }
      const nullProto = Object.assign(Object.create(null) as object, { a: 1 });
      expect(keyOfSource(new Point(1, 2))).toBe('{"x":1,"y":2}');
      expect(keyOfSource(new Point(1, 2))).not.toBe(keyOfSource(new Point(1, 3)));
      expect(keyOfSource(new Json())).toBe('"json"');
      expect(keyOfSource(nullProto)).toBe('{"a":1}');
      expect(keyOfSource(new Date(0))).toBe('"1970-01-01T00:00:00.000Z"');
      expect(keyOfSource(new URL('https://a.com/'))).toBe('"https://a.com/"');
      expect(keyOfSource({})).toBe('{}');
      expect(keyOfSource([])).toBe('[]');
      expect(keyOfSource(new Uint8Array([1, 2]))).not.toBe(keyOfSource(new Uint8Array([1, 3])));
    });

    test('plain data from another realm is a source value like any other', () => {
      const other = vm.runInNewContext('({ a: {}, b: [], c: [1, { d: 2 }] })') as unknown;
      expect(keyOfSource(other)).toBe(keyOfSource({ a: {}, b: [], c: [1, { d: 2 }] }));
      expect(keyOfSource(vm.runInNewContext('[1, {}]'))).toBe('[1,{}]');
      expect(keyOfSource(vm.runInNewContext('Object.create(null)'))).toBe('{}');
      // A RegExp of another realm is still refused.
      expect(() => keyOfSource(vm.runInNewContext('({ q: /a/ })'))).toThrow(/RegExp|no data of its own/);
    });

    test('in production they are refused as well, not given a key that others share', async () => {
      // `DEV` is read when the module loads: load it again with NODE_ENV set.
      vi.resetModules();
      vi.stubEnv('NODE_ENV', 'production');
      try {
        const { resource: production } = await import('../src/reactivity');
        const api = backend<unknown>();
        expect(() => production(() => new Map([['a', 1]]), api.fetcher, { name: 'maps' })).toThrow(/maps.*Map/s);
        expect(() => production(() => new Set([1]), api.fetcher, { name: 'sets' })).toThrow(/sets.*Set/s);
        expect(() => production(() => ({ run: () => 1 }), api.fetcher, { name: 'fns' })).toThrow(/fns.*function/s);
        expect(() => production(() => ({ n: 1n }), api.fetcher, { name: 'big' })).toThrow(/big.*cannot be turned into JSON/s);
        expect(() => production(() => ({ q: /a/ }), api.fetcher, { name: 'res' })).toThrow(/res.*RegExp/s);
        expect(() => production(() => new URLSearchParams('a=1'), api.fetcher, { name: 'params' })).toThrow(/params.*URLSearchParams/s);
        expect(() => production(() => ({ q: new Error('x') }), api.fetcher, { name: 'errs' })).toThrow(/errs.*Error/s);
        const circular: Record<string, unknown> = {};
        circular.self = circular;
        expect(() => production(() => circular, api.fetcher, { name: 'loop' })).toThrow(/loop.*cannot be turned into JSON/s);
      } finally {
        vi.unstubAllEnvs();
        vi.resetModules();
      }
    });

    test('values that JSON writes the same do not share a key', async () => {
      const values: unknown[] = [
        { page: NaN },
        { page: null },
        { page: Infinity },
        { page: -Infinity },
        { a: undefined },
        {},
        [undefined],
        [null],
        [NaN],
        ['NaN'],
        // What the marker for NaN would look like, if it were data.
        { '\0': 'NaN' },
        { '\0\0': 'NaN' },
      ];
      const api = backend<unknown>();
      const index = signal(0);
      const data = resource(() => values[index.get()], api.fetcher, { staleTime: Infinity });
      const { stop } = watching(() => data.current);
      for (let i = 0; i < values.length; i++) {
        index.set(i);
        expect(api.requests).toHaveLength(i + 1);
        api.last().resolve(String(i));
        await settle();
      }
      // Every one has its own answer.
      for (let i = values.length - 1; i >= 0; i--) {
        index.set(i);
        expect(data.current).toBe(String(i));
      }
      expect(api.requests).toHaveLength(values.length);
      stop();
    });

    test('keys of plain data are the same as before', () => {
      const keyOf = (value: unknown) => keyOfSource(value);
      expect(keyOf('a')).toBe('"a"');
      expect(keyOf(1)).toBe('1');
      expect(keyOf({ b: [1, null, 'x'], a: true })).toBe('{"a":true,"b":[1,null,"x"]}');
      // A key that is only NULs gets one more, so that it cannot be taken for a marker.
      expect(keyOf({ '\0': 1 })).toBe('{"\\u0000\\u0000":1}');
      expect(keyOf({ '\0a': 1 })).toBe('{"\\u0000a":1}');
    });

    describe('property', () => {
      type Json = number | string | boolean | null | undefined | Json[] | { [key: string]: Json };

      const json = fc.letrec<{ tree: Json }>((tie) => ({
        tree: fc.oneof(
          { depthSize: 'small', withCrossShrink: true },
          fc.double(),
          fc.string(),
          fc.boolean(),
          fc.constant(null),
          fc.constant(undefined),
          fc.array(tie('tree'), { maxLength: 4 }),
          fc.dictionary(fc.oneof(fc.string({ maxLength: 3 }), fc.constantFrom('\0', '\0\0', 'a', 'b')), tie('tree'), { maxKeys: 4 }),
        ),
      })).tree;

      /** The same data, told apart as the cache must: NaN, `undefined` and `null` are three values. -0 and 0 are one, as JSON writes both as 0. */
      const same = (a: Json, b: Json): boolean => {
        if (typeof a === 'number' && typeof b === 'number') return a === b || (a !== a && b !== b);
        if (Array.isArray(a) || Array.isArray(b)) {
          return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => same(item, b[i]));
        }
        if (typeof a === 'object' && typeof b === 'object' && a !== null && b !== null) {
          const names = Object.keys(a);
          return names.length === Object.keys(b).length && names.every((name) => Object.hasOwn(b, name) && same(a[name]!, b[name]!));
        }
        return a === b;
      };

      // A source that is idle (a top-level `undefined`, `null` or `false`) has no key.
      const source = json.filter((value) => value !== undefined && value !== null && value !== false);
      const keyOf = (value: Json) => keyOfSource(value);

      test('two source values share a key only if they are the same data', () => {
        fc.assert(fc.property(source, source, (a, b) => (keyOf(a) === keyOf(b)) === same(a, b)), { numRuns: 1000 });
      });

      // Values that JSON writes as `{}`: they are refused, wherever they sit in the data.
      const empty = fc.constantFrom<() => unknown>(
        () => /a/,
        () => /b/g,
        () => new URLSearchParams('a=1'),
        () => new URLSearchParams(),
        () => new Error('x'),
        () => new TypeError('y'),
        () => new (class { #x = 1; x() { return this.#x; } })(),
        () => new ArrayBuffer(2),
      );
      const withEmpty = fc.tuple(empty, fc.oneof(fc.constant('top'), fc.constant('inside'), fc.constant('list'))).map(([make, where]) => {
        const value = make();
        return where === 'top' ? value : where === 'inside' ? { q: value } : [1, value];
      });

      test('a value that JSON would write as {} is refused', () => {
        fc.assert(fc.property(withEmpty, (value) => {
            expect(() => keyOfSource(value)).toThrow(/cannot be turned into JSON/);
          }), { numRuns: 100 });
      });

      test('the same in production', async () => {
        vi.resetModules();
        vi.stubEnv('NODE_ENV', 'production');
        try {
          const { resource: production } = await import('../src/reactivity');
          const productionKey = (value: Json) => keyOfSource(value, production);
          fc.assert(fc.property(source, source, (a, b) => (productionKey(a) === productionKey(b)) === same(a, b)), { numRuns: 1000 });
          fc.assert(fc.property(withEmpty, (value) => {
              expect(() => productionKey(value as Json)).toThrow(/cannot be turned into JSON/);
            }), { numRuns: 100 });
        } finally {
          vi.unstubAllEnvs();
          vi.resetModules();
        }
      });
    });
  });

  describe('clear', () => {
    test('drops the data of a user: another user never sees it, and signing in again fetches', async () => {
      const api = backend<string | undefined>();
      const user = signal<string | undefined>('ann');
      const orders = resource(() => user.get(), api.fetcher, { staleTime: Infinity });
      const { seen, stop } = watching(() => [orders.current, orders.loading] as const);
      api.last().resolve("ann's orders");
      await settle();
      expect(seen.at(-1)).toEqual(["ann's orders", false]);

      // Sign out: the source is idle, and the cache is emptied.
      user.set(undefined);
      orders.clear();
      expect(seen.at(-1)).toEqual([undefined, false]);
      expect(api.requests).toHaveLength(1);

      user.set('bob');
      expect(api.requests).toHaveLength(2);
      expect(seen.at(-1)).toEqual([undefined, true]);
      api.last().resolve("bob's orders");
      await settle();
      expect(seen.at(-1)).toEqual(["bob's orders", false]);

      // Ann again, within staleTime: fetched, not shown from the cache.
      user.set(undefined);
      orders.clear();
      user.set('ann');
      expect(api.requests).toHaveLength(3);
      expect(seen.at(-1)).toEqual([undefined, true]);
      stop();
    });

    test('without clear, the cache would show the first user\'s data to the same source value', async () => {
      const api = backend<string>();
      const user = signal<string | undefined>('ann');
      const orders = resource(() => user.get(), api.fetcher, { staleTime: Infinity });
      const { seen, stop } = watching(() => orders.current);
      api.last().resolve("ann's orders");
      await settle();
      user.set(undefined);
      user.set('ann');
      expect(api.requests).toHaveLength(1);
      expect(seen.at(-1)).toBe("ann's orders");
      stop();
    });

    test('keepPrevious does not keep the data that was cleared', async () => {
      const api = backend<string>();
      const user = signal<string | undefined>('ann');
      const orders = resource(() => user.get(), api.fetcher, { staleTime: Infinity, keepPrevious: true });
      const { seen, stop } = watching(() => [orders.current, orders.loading] as const);
      api.last().resolve("ann's orders");
      await settle();
      user.set('bob');
      expect(seen.at(-1)).toEqual(["ann's orders", true]);
      orders.clear();
      expect(seen.at(-1)).toEqual([undefined, true]);
      user.set(undefined);
      expect(seen.at(-1)).toEqual([undefined, false]);
      stop();
    });

    test('with no reader it empties the cache, and the next reader fetches', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher, { initial: 'seed', staleTime: Infinity });
      // `initial` is the answer for the first source value: nothing is fetched.
      const first = watching(() => data.current);
      expect(api.requests).toHaveLength(0);
      first.stop();
      await settle();

      data.clear();
      expect(api.requests).toHaveLength(0);
      expect([data.current, data.loading]).toEqual(['seed', true]);
      const second = watching(() => [data.current, data.loading] as const);
      expect(api.requests).toHaveLength(1);
      expect(second.seen).toEqual([['seed', true]]);
      api.last().resolve('A');
      await settle();
      expect(second.seen.at(-1)).toEqual(['A', false]);
      second.stop();
      await settle();

      data.clear();
      expect(data.current).toBe('seed');
      expect(data.loading).toBe(true);
    });

    test('a running request is cancelled, and its late answer is dropped', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher);
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      const first = api.last();
      data.clear();
      expect(first.signal.aborted).toBe(true);
      first.resolve('late');
      await settle();
      expect(seen.at(-1)).toEqual([undefined, true]);
      expect(data.current).toBeUndefined();

      api.last().resolve('fresh');
      await settle();
      expect(seen.at(-1)).toEqual(['fresh', false]);
      stop();
    });

    test('with a reader it fetches again, for the source as it is now', async () => {
      const api = backend<string>();
      const id = signal('a');
      const data = resource(() => id.get(), api.fetcher, { staleTime: Infinity });
      const { seen, stop } = watching(() => [data.current, data.loading, data.error] as const);
      api.last().reject(new Error('x'));
      await settle();
      expect(seen.at(-1)![2]).toBeInstanceOf(Error);

      data.clear();
      expect(seen.at(-1)).toEqual([undefined, true, undefined]);
      await settle();
      expect(api.requests).toHaveLength(2);
      expect(api.last().arg).toBe('a');
      api.last().resolve('A');
      await settle();
      expect(seen.at(-1)).toEqual(['A', false, undefined]);
      // Everything else was dropped: going to another value and back fetches.
      id.set('b');
      api.last().resolve('B');
      await settle();
      data.clear();
      await settle();
      expect(api.last().arg).toBe('b');
      id.set('a');
      expect(api.requests).toHaveLength(5);
      stop();
    });

    test('while the last reader is leaving, a reader that comes in the same task fetches', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher, { staleTime: Infinity });
      const first = watching(() => data.current);
      api.last().resolve('A');
      await settle();
      first.stop();
      data.clear();
      const second = watching(() => [data.current, data.loading] as const);
      expect(api.requests).toHaveLength(2);
      expect(second.seen).toEqual([[undefined, true]]);
      api.last().resolve('B');
      await settle();
      expect(second.seen.at(-1)).toEqual(['B', false]);
      second.stop();
    });

    test('invalidate while the last reader is leaving: a reader that comes in the same task fetches again', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher, { staleTime: Infinity });
      const first = watching(() => data.current);
      api.last().resolve('A');
      await settle();
      first.stop();
      void data.invalidate();
      expect(api.requests).toHaveLength(1);
      const second = watching(() => [data.current, data.loading] as const);
      // The stale data stays visible while the new one comes.
      expect(api.requests).toHaveLength(2);
      expect(second.seen).toEqual([['A', true]]);
      api.last().resolve('B');
      await settle();
      expect(second.seen.at(-1)).toEqual(['B', false]);
      second.stop();
    });

    test('a reader that comes in the same task as the last one left fetches nothing, if nothing was dropped', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher);
      const first = watching(() => data.current);
      api.last().resolve('A');
      await settle();
      first.stop();
      const second = watching(() => data.current);
      expect(api.requests).toHaveLength(1);
      second.stop();
    });

    test('a clear while the last reader leaves, and no reader in the task after it, fetches nothing', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher, { staleTime: Infinity });
      const first = watching(() => data.current);
      api.last().resolve('A');
      await settle();
      first.stop();
      data.clear();
      await settle();
      expect(api.requests).toHaveLength(1);
      // The next reader to come fetches, as for a resource with no reader.
      const second = watching(() => data.current);
      expect(api.requests).toHaveLength(2);
      second.stop();
    });

    test('a reader that goes after the clear, before the current code has ended, causes no request', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher, { staleTime: Infinity });
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      api.last().resolve('A');
      await settle();
      // As React does after `router.go(path); data.clear()`: it renders the next page in a microtask.
      queueMicrotask(stop);
      data.clear();
      expect(seen.at(-1)).toEqual([undefined, true]);
      await settle();
      expect(api.requests).toHaveLength(1);
      expect([data.current, data.loading]).toEqual([undefined, true]);
      const second = watching(() => data.current);
      expect(api.requests).toHaveLength(2);
      second.stop();
    });

    test('a reader that takes the place of the one that went makes the one request', async () => {
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher, { staleTime: Infinity });
      const first = watching(() => data.current);
      api.last().resolve('A');
      await settle();
      let second: { stop(): void } | undefined;
      queueMicrotask(() => {
        first.stop();
        // After the clear has seen that nobody reads.
        queueMicrotask(() => (second = watching(() => data.current)));
      });
      data.clear();
      await settle();
      expect(api.requests).toHaveLength(2);
      expect(api.last().signal.aborted).toBe(false);
      second!.stop();
    });

    test('a set, a refetch or another source value right after it takes the place of its request', async () => {
      const api = backend<string>();
      const id = signal('a');
      const data = resource(() => id.get(), api.fetcher, { staleTime: Infinity });
      const { seen, stop } = watching(() => [data.current, data.loading] as const);
      api.last().resolve('A');
      await settle();
      data.clear();
      data.set('mine');
      await settle();
      expect(api.requests).toHaveLength(1);
      expect(seen.at(-1)).toEqual(['mine', false]);

      data.clear();
      void data.refetch();
      await settle();
      expect(api.requests).toHaveLength(2);

      data.clear();
      id.set('b');
      await settle();
      expect(api.requests).toHaveLength(3);
      expect(api.last().arg).toBe('b');
      stop();
    });

    test('on the server it empties the cache and fetches nothing', async () => {
      vi.unstubAllGlobals();
      const api = backend<string>();
      const data = resource(() => 'a', api.fetcher);
      const loaded = data.load();
      api.last().resolve('A');
      await loaded;
      expect(data.dehydrate()).toEqual({ key: '"a"', data: 'A' });
      data.clear();
      expect(data.dehydrate()).toBeUndefined();
      expect(api.requests).toHaveLength(1);
    });
  });

  describe('a null answer', () => {
    test('is shown while hydrating, not initial', () => {
      const data = resource<number, string | null>(
        () => 1,
        () => Promise.resolve(null),
        { initial: 'placeholder', hydrate: { key: '1', data: null } },
      );
      setHydrating(true);
      expect(data.current).toBeNull();
      setHydrating(false);
    });
  });

  describe('load on the server, for a module and for a request', () => {
    test('a resource of a module is refused while a request renders, and one made in it is not', async () => {
      const api = backend<number>();
      const shared = resource(() => 1, api.fetcher);
      await expect(inComponent(() => shared.load())).rejects.toThrow(/while rendering on the server/);
      expect(api.requests).toHaveLength(0);

      const perRequest = inComponent(() => resource(() => 1, api.fetcher));
      const loaded = inComponent(() => perRequest.load());
      api.last().resolve('ok');
      await expect(loaded).resolves.toBe('ok');
      // Outside a render, at module level, it is not caught: a loader must not do it.
      const other = resource(() => 1, api.fetcher);
      const outside = other.load();
      api.last().resolve('x');
      await expect(outside).resolves.toBe('x');
    });
  });

  describe('made while a component renders', () => {
    afterEach(() => setRenderCheck(() => false));

    test('on the client it is refused, as new state is on every render', () => {
      setRenderCheck(() => true);
      expect(() => resource(() => 1, backend<number>().fetcher)).toThrow(/while a component was rendering/);
    });

    test('on the server a request makes its own', () => {
      vi.unstubAllGlobals();
      setRenderCheck(() => true);
      expect(() => resource(() => 1, backend<number>().fetcher)).not.toThrow();
    });
  });

  describe('types', () => {
    test('both forms', () => {
      const withSource = resource(
        () => ({ page: 1 }) as { page: number } | undefined,
        (source, context) => {
          expectTypeOf(source).toEqualTypeOf<{ page: number }>();
          expectTypeOf(context).toEqualTypeOf<ResourceContext>();
          return Promise.resolve(['a']);
        },
      );
      expectTypeOf(withSource).toEqualTypeOf<Resource<string[], string[] | undefined, { page: number }>>();
      expectTypeOf(withSource.current).toEqualTypeOf<string[] | undefined>();
      expectTypeOf(withSource.loading).toEqualTypeOf<boolean>();
      expectTypeOf(withSource.error).toEqualTypeOf<unknown>();
      expectTypeOf(withSource.refetch).toEqualTypeOf<() => Promise<string[] | undefined>>();
      expectTypeOf(withSource.set).toEqualTypeOf<(value: string[], options?: { for: { page: number } }) => void>();
      expectTypeOf(withSource.update).toEqualTypeOf<
        (fn: (current: string[]) => string[], options?: { for: { page: number } }) => void
      >();
      expectTypeOf(withSource.load).toEqualTypeOf<(options?: ResourceLoadOptions) => Promise<string[] | undefined>>();
      expectTypeOf(withSource.dehydrate).toEqualTypeOf<() => { key: string; data: string[] } | undefined>();
      expectTypeOf(withSource.invalidate).toEqualTypeOf<() => Promise<void>>();
      expectTypeOf(withSource.clear).toEqualTypeOf<() => void>();

      const alone = resource((context) => {
        expectTypeOf(context.signal).toEqualTypeOf<AbortSignal>();
        return Promise.resolve(1);
      });
      expectTypeOf(alone).toEqualTypeOf<Resource<number, number | undefined, never>>();

      const withInitial = resource(() => Promise.resolve('x'), { initial: 'y' });
      expectTypeOf(withInitial).toEqualTypeOf<Resource<string, string, never>>();
      expectTypeOf(withInitial.current).toEqualTypeOf<string>();

      resource(() => 1, () => Promise.resolve('x'), {
        initial: 'y',
        staleTime: 1,
        max: 2,
        keepPrevious: true,
        refetchOnFocus: true,
        name: 'n',
      });

      // @ts-expect-error: the source form needs a fetcher
      resource(() => 1);
    });

    test('current is T with initial, T | undefined without', () => {
      const withSource = resource(() => 1, () => Promise.resolve('x'), { initial: 'y' });
      expectTypeOf(withSource.current).toEqualTypeOf<string>();
      const withoutInitial = resource(() => 1, () => Promise.resolve('x'));
      expectTypeOf(withoutInitial.current).toEqualTypeOf<string | undefined>();
      const alone = resource(() => Promise.resolve(1));
      expectTypeOf(alone.current).toEqualTypeOf<number | undefined>();

      // An `initial` that may be undefined does not make `current` definite.
      const maybe = undefined as string[] | undefined;
      const optional = resource(() => Promise.resolve([] as string[]), { initial: maybe });
      expectTypeOf(optional).toEqualTypeOf<Resource<string[], string[] | undefined, never>>();
      expectTypeOf(optional.current).toEqualTypeOf<string[] | undefined>();

      const typed = resource(() => Promise.resolve([] as string[]), { initial: [] as string[] });
      expectTypeOf(typed.current).toEqualTypeOf<string[]>();
      const plain = resource(() => Promise.resolve([] as string[]), { initial: [] });
      expectTypeOf(plain.current).toEqualTypeOf<string[]>();

      // A field typed `Resource<T>` still takes it.
      const field: Resource<string> = withSource;
      expect(field).toBe(withSource);

      // @ts-expect-error: without `initial`, `current` can be undefined
      const strict: Resource<string, string> = resource(() => Promise.resolve('x'));
      expect(strict).toBeDefined();
    });
  });
});
