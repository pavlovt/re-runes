// `fetchClient`: the client of `bindResource` for plain `fetch`.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { effect } from '../src/graph';
import { bindResource, fetchClient, HttpError, type FetchClientOptions } from '../src/reactivity';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A `fetch` that keeps what it was asked, and answers with `answer`. */
function server(answer: () => Response = () => Response.json({ ok: true })) {
  const asked: { url: string; init: RequestInit }[] = [];
  const fetch = (async (url: RequestInfo | URL, init: RequestInit = {}) => {
    asked.push({ url: String(url), init });
    return answer();
  }) as typeof globalThis.fetch;
  const send = (call: Parameters<ReturnType<typeof fetchClient>['send']>[0], options: FetchClientOptions = {}) =>
    fetchClient({ fetch, ...options }).send(call, { signal: new AbortController().signal });
  const headers = (n = -1) => new Headers(asked.at(n)!.init.headers);
  return { asked, fetch, send, headers };
}

describe('fetchClient', () => {
  test('a call is a URL, after the base', async () => {
    const { asked, send } = server();
    expect(await send('/todos', { baseURL: '/api' })).toEqual({ ok: true });
    await send('todos', { baseURL: 'https://api.test/v1/' });
    await send('https://other.test/x', { baseURL: '/api' });
    await send('//cdn.test/x', { baseURL: '/api' });
    await send('/todos');
    expect(asked.map((one) => one.url)).toEqual([
      '/api/todos',
      'https://api.test/v1/todos',
      'https://other.test/x',
      '//cdn.test/x',
      '/todos',
    ]);
    expect(asked[0]!.init.method).toBe('GET');
  });

  test('a query is written from an object: nothing for what is missing, and a list is repeated', async () => {
    const { asked, send } = server();
    await send({ url: '/todos', query: { done: false, page: 2, q: 'a b&c', none: undefined, no: null, tag: ['x', 'y'] } });
    await send({ url: '/todos?sort=title#top', query: { page: 1 } });
    await send({ url: '/todos', query: {} });
    expect(asked.map((one) => one.url)).toEqual([
      '/todos?done=false&page=2&q=a+b%26c&tag=x&tag=y',
      '/todos?sort=title&page=1#top',
      '/todos',
    ]);
  });

  test('a body is sent as JSON with POST, and a string as it is', async () => {
    const { asked, send, headers } = server();
    await send({ url: '/search', body: { words: ['a'] } });
    expect(asked[0]!.init).toMatchObject({ method: 'POST', body: '{"words":["a"]}' });
    expect(headers().get('content-type')).toBe('application/json');
    await send({ url: '/search', method: 'put', body: 'plain', headers: { 'content-type': 'text/plain' } });
    expect(asked[1]!.init).toMatchObject({ method: 'PUT', body: 'plain' });
    expect(headers().get('content-type')).toBe('text/plain');
    await send('/todos');
    expect('body' in asked[2]!.init).toBe(false);
  });

  test('headers: `accept`, those of the client, then those of the call', async () => {
    const { send, headers } = server();
    await send({ url: '/todos', headers: { 'x-one': 'call' } }, { headers: { 'x-one': 'client', 'x-two': 'client' } });
    expect([headers().get('accept'), headers().get('x-one'), headers().get('x-two')]).toEqual([
      'application/json',
      'call',
      'client',
    ]);
    // A function is asked at each call, for a token that changes.
    let token = 0;
    const options = { headers: async () => ({ authorization: `Bearer ${++token}` }) };
    await send('/a', options);
    await send('/a', options);
    expect(headers().get('authorization')).toBe('Bearer 2');
  });

  test('the signal and `credentials` are passed on', async () => {
    const { asked, fetch } = server();
    const controller = new AbortController();
    await fetchClient({ fetch, credentials: 'include' }).send('/todos', { signal: controller.signal });
    expect(asked[0]!.init.signal).toBe(controller.signal);
    expect(asked[0]!.init.credentials).toBe('include');
  });

  test('the answer is parsed by its content-type', async () => {
    expect(await server(() => Response.json([1, 2])).send('/a')).toEqual([1, 2]);
    expect(await server(() => new Response('hello', { headers: { 'content-type': 'text/plain' } })).send('/a')).toBe('hello');
    expect(
      await server(() => new Response('{"a":1}', { headers: { 'content-type': 'application/problem+json' } })).send('/a'),
    ).toEqual({ a: 1 });
    expect(await server(() => new Response(null, { status: 204 })).send('/a')).toBeUndefined();
    expect(await server(() => new Response('', { headers: { 'content-type': 'application/json' } })).send('/a')).toBeUndefined();
  });

  test('an answer that is not ok throws an HttpError with the status and the body', async () => {
    const { send } = server(() => Response.json({ title: 'No such list' }, { status: 404, statusText: 'Not Found' }));
    const error = await send({ url: '/lists/9', query: { a: 1 } }, { baseURL: '/api' }).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({
      name: 'HttpError',
      status: 404,
      statusText: 'Not Found',
      url: '/api/lists/9?a=1',
      body: { title: 'No such list' },
      message: '404 Not Found for GET /api/lists/9?a=1',
    });
    // A body that does not parse does not hide the status.
    const broken = server(() => new Response('<html>', { status: 502, headers: { 'content-type': 'application/json' } }));
    expect(await broken.send('/a').catch((thrown: unknown) => thrown)).toMatchObject({ status: 502, body: undefined });
  });

  test('an answer that is ok and does not parse rejects', async () => {
    const { send } = server(() => new Response('<html>', { headers: { 'content-type': 'application/json' } }));
    await expect(send('/a')).rejects.toBeInstanceOf(SyntaxError);
  });

  describe('with bindResource', () => {
    beforeEach(() => vi.stubGlobal('document', {}));
    afterEach(() => vi.unstubAllGlobals());

    test('a resource shows the answer, and the error of one that is not ok', async () => {
      let status = 200;
      const { asked, fetch } = server(() => Response.json({ n: asked.length }, { status }));
      const resource = bindResource(fetchClient({ baseURL: '/api', fetch }));
      const todos = resource<{ n: number }>(() => ({ url: '/todos', query: { done: false } }));
      const stop = effect(() => void [todos.current, todos.error]);
      await settle();
      expect(asked[0]!.url).toBe('/api/todos?done=false');
      expect(todos.current).toEqual({ n: 1 });

      status = 500;
      await todos.refetch();
      expect(todos.error).toMatchObject({ status: 500, body: { n: 2 } });
      // The data stays when a refetch fails.
      expect(todos.current).toEqual({ n: 1 });
      stop();
    });

    test('a request that is aborted is the one of the source before', async () => {
      const signals: AbortSignal[] = [];
      const fetch = ((_: unknown, init: RequestInit) => {
        signals.push(init.signal!);
        return new Promise<Response>(() => {});
      }) as typeof globalThis.fetch;
      const { signal } = await import('../src/graph');
      const id = signal(1);
      const todo = bindResource(fetchClient({ fetch }))(() => `/todos/${id.get()}`);
      const stop = effect(() => void todo.current);
      await settle();
      id.set(2);
      await settle();
      expect(signals.map((one) => one.aborted)).toEqual([true, false]);
      stop();
    });
  });
});

// M67: a loader sees the failure of a bound resource as the client threw it.
test('load({ throw: true }) of a resource bound to fetchClient rejects with the HttpError', async () => {
  const api = bindResource(fetchClient({ fetch: async () => Response.json({ title: 'Down' }, { status: 503, statusText: 'Unavailable' }) }));
  const todos = api<{ n: number }>(() => '/todos');
  const error = await todos.load({ throw: true }).catch((thrown: unknown) => thrown);
  expect(error).toBeInstanceOf(HttpError);
  expect(error).toMatchObject({ status: 503, body: { title: 'Down' } });
  await expect(todos.load()).resolves.toBeUndefined();
});
