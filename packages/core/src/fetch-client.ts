// The client of `bindResource` for plain `fetch`: what every app writes around it, and no more.
import type { ResourceClient } from './resource-client';

type QueryValue = string | number | boolean | null | undefined;

/** A call of `fetchClient` with more than a URL. It is plain data, as every source value of a resource is. */
export interface FetchCall {
  /** Where it goes, after `baseURL`: `/todos`. A URL with a scheme is used as it is. */
  url: string;
  /** The query: `{ done: false, tag: ['a', 'b'] }`. `undefined` and `null` are left out, and a list is repeated. */
  query?: Record<string, QueryValue | readonly Exclude<QueryValue, null | undefined>[]>;
  /** `GET`, or `POST` when there is a `body`. */
  method?: string;
  /** Over those of the client. */
  headers?: Record<string, string>;
  /** Sent as JSON. A string is sent as it is. */
  body?: unknown;
}

export interface FetchClientOptions {
  /** Before every URL that has no scheme: `/api`, or `https://api.example.com/v1`. */
  baseURL?: string;
  /** For every call. A function is asked at each call, for a token that changes. */
  headers?: Record<string, string> | (() => Record<string, string> | Promise<Record<string, string>>);
  /** The `credentials` of `fetch`: `'include'` sends cookies to another origin. */
  credentials?: RequestCredentials;
  /** The `fetch` to use. On a server give the one of the request, and make the client for the request. */
  fetch?: typeof globalThis.fetch;
}

/** An answer that is not ok (not 2xx): what `error` of the resource is then. */
export class HttpError extends Error {
  override name = 'HttpError';
  /** The status of the answer: `404`. */
  readonly status: number;
  readonly statusText: string;
  readonly url: string;
  /** The body of the answer, parsed as one that is ok would be. */
  readonly body: unknown;

  constructor(method: string, url: string, response: Response, body: unknown) {
    super(`${response.status}${response.statusText ? ` ${response.statusText}` : ''} for ${method} ${url}`);
    this.status = response.status;
    this.statusText = response.statusText;
    this.url = url;
    this.body = body;
  }
}

const withBase = (base: string | undefined, url: string): string =>
  !base || /^([a-z][a-z\d+.-]*:|\/\/)/i.test(url) ? url : `${base.replace(/\/+$/, '')}/${url.replace(/^\/+/, '')}`;

function withQuery(url: string, query: FetchCall['query']): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    for (const one of Array.isArray(value) ? value : [value]) {
      if (one !== undefined && one !== null) params.append(name, String(one));
    }
  }
  const text = params.toString();
  if (!text) return url;
  const [path, hash = ''] = url.split(/(?=#)/);
  return `${path}${path!.includes('?') ? '&' : '?'}${text}${hash}`;
}

/** The body as the `content-type` says: JSON, or text. Nothing for an answer without one. */
async function parsed(response: Response): Promise<unknown> {
  if (response.status === 204 || response.status === 205) return undefined;
  const text = await response.text();
  if (text === '') return undefined;
  return /[/+]json\b/i.test(response.headers.get('content-type') ?? '') ? JSON.parse(text) : text;
}

/**
 * A client for `bindResource` that uses `fetch`: `bindResource(fetchClient({ baseURL: '/api' }))`.
 * A call is a URL, or an object with `url`, `query`, `method`, `headers` and `body`. The answer is
 * parsed by its `content-type`, and one that is not ok throws an `HttpError` with its `status`
 * and `body`. It keeps nothing and tries once: for a cache that hears its writes, for retries and
 * for time limits there is torioki.
 */
export function fetchClient(options: FetchClientOptions = {}): ResourceClient<string | FetchCall> {
  return {
    async send(call, { signal }) {
      const { url: path, query, method: given, headers: own, body }: FetchCall = typeof call === 'string' ? { url: call } : call;
      const url = withQuery(withBase(options.baseURL, path), query);
      const method = (given ?? (body === undefined ? 'GET' : 'POST')).toUpperCase();
      const headers = new Headers({ accept: 'application/json' });
      const shared = typeof options.headers === 'function' ? await options.headers() : options.headers;
      for (const [name, value] of Object.entries({ ...shared, ...own })) headers.set(name, value);
      const text = typeof body === 'string';
      if (body !== undefined && !text && !headers.has('content-type')) headers.set('content-type', 'application/json');
      const response = await (options.fetch ?? fetch)(url, {
        method,
        headers,
        signal,
        ...(body !== undefined && { body: text ? body : JSON.stringify(body) }),
        ...(options.credentials && { credentials: options.credentials }),
      });
      if (!response.ok) {
        // A body that cannot be read or parsed must not hide the status.
        throw new HttpError(method, url, response, await parsed(response).catch(() => undefined));
      }
      return parsed(response);
    },
  };
}
