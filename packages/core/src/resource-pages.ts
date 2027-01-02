// `pages`: a list that is asked for page by page, as one answer of a resource. The answer of a source value is
// the pages that were asked for so far, so all that `Resource` does with an answer holds for the list: it is kept
// for its source value, written with `update()`, and asked for again, page by page, when it is old.

import { Resource, type ResourceContext, type ResourceIdle, type ResourceOptions, keyOf } from './resource';
import { type Carried, type ResourceClient, boundTo } from './resource-client';
import { snapshot } from './snapshot';

// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

/** What the fetcher of `pages` is given besides the source. */
export interface PageContext<C> extends ResourceContext {
  /** What `next` gave for the page before; `undefined` for the first page. */
  cursor: C | undefined;
}

export interface PagesOptions<P, C, S> extends ResourceOptions<P[]> {
  /**
   * The cursor of the page after `last`, or `undefined` when `last` is the last one. `source` is the source
   * value of the list, and `pages` the pages up to `last`, for an API that takes an offset. It only computes:
   * `hasMore` runs it on each read.
   */
  next: (last: P, source: S, pages: readonly P[]) => C | undefined;
  /** Every request reads to the end, so `more()` has nothing to do. Default `false`. */
  all?: boolean;
}

/** In development: whether `next` gave the cursor that it was given. What has no JSON form is compared as it is. */
function isSame(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  try {
    return keyOf(a, '') === keyOf(b, '');
  } catch {
    return false;
  }
}

/**
 * A resource whose `current` is the pages so far. A request for the list (a start, a new source value, `refetch`,
 * `invalidate`, `load`) asks for as many pages as are kept for the source value, one after another, each with the
 * cursor of the new page before it, and shows them together at the end.
 */
export class Pages<P, Current extends P[] | undefined = P[] | undefined, Source = unknown> extends Resource<P[], Current, Source> {
  readonly #ask: (source: any, context: PageContext<any>) => Promise<P>;
  // `any` and not `P`, as for `#follow` of `Resource`.
  readonly #next: (last: any, source: any, pages: readonly any[]) => unknown;
  readonly #all: boolean;
  readonly #called: string;

  constructor(fetcher: (context: PageContext<any>) => Promise<P>, options: PagesOptions<P, any, never>);
  // The types of the source and the cursor are checked by `pages`.
  constructor(source: () => unknown, fetcher: (source: any, context: PageContext<any>) => Promise<P>, options: PagesOptions<P, any, any>);
  constructor(first: (...args: any[]) => any, second: unknown, third?: PagesOptions<P, any, any>) {
    const read = (source: unknown, { signal }: ResourceContext) => this.#read(source, (this._kept()?.length ?? 1) + (this._grows() ? 1 : 0), signal);
    const options = third ?? (second as PagesOptions<P, any, any>);
    if (typeof second === 'function') {
      // A copy, so that every page is asked for with the state that the first was asked for with.
      super(() => snapshot(first()), read, { ...options, name: options.name ?? (first.name || undefined) });
      this.#ask = second as (source: any, context: PageContext<any>) => Promise<P>;
    } else {
      super((context) => read(undefined, context), options);
      this.#ask = (_, context) => first(context);
    }
    this.#next = options.next;
    this.#all = options.all ?? false;
    this.#called = options.name ?? 'pages()';
  }

  /** Whether the list of the source value of now has a page after it. `false` with no answer for it. */
  get hasMore(): boolean {
    const [list, source] = this._answer();
    return this.#after(list, source) !== undefined;
  }

  /** A request that `more()` started is running. `loading` is `true` then, too. */
  get loadingMore(): boolean {
    return this._growing();
  }

  /**
   * What the last `more()` threw, until a later request succeeds or the source changes, so that "try again" can
   * stand under the last row for it alone. `error` has it too, and what a `refetch()` of the list threw only that.
   */
  get moreError(): unknown {
    return this._growError();
  }

  /**
   * Asks for the next page and adds it to the list, which is then as fresh as an answer. While a request for the
   * list runs, or when the list was invalidated, it asks for the whole list and one page more instead. It does
   * nothing while `hasMore` is `false`, and a second call joins the first. The promise ends when the page has
   * been handled; it never rejects: see `error`. After an error the next call asks for the same page.
   */
  more(): Promise<void> {
    if (this.#all) return Promise.resolve();
    return this._grow((list: P[], source, old) => {
      const cursor = this.#after(list, source);
      if (cursor === undefined) return undefined;
      return async (signal) => {
        if (old) {
          const whole = await this.#read(source, list.length + 1, signal);
          return () => whole;
        }
        const page = await this.#ask(source, { cursor, signal });
        // To the list as it is now: a write may have come meanwhile.
        return (now: P[]) => [...now, page];
      };
    });
  }

  #after(list: P[] | undefined, source: unknown): unknown {
    return list?.length ? this.#next(list[list.length - 1]!, source, list) : undefined;
  }

  async #read(source: unknown, count: number, signal: AbortSignal): Promise<P[]> {
    const list: P[] = [];
    let cursor: unknown;
    do {
      list.push(await this.#ask(source, { cursor, signal }));
      // Dropped, so nothing more is asked for.
      if (signal.aborted) break;
      const next = this.#after(list, source);
      if (DEV && this.#all && next !== undefined && isSame(next, cursor)) {
        throw new Error(
          `re-runes: \`next\` of ${this.#called} gave the cursor that it was given, so reading to the end would ` +
            'never end. Give `undefined` after the last page.',
        );
      }
      cursor = next;
    } while (cursor !== undefined && (this.#all || list.length < count));
    return list;
  }
}

/**
 * A list that grows page by page: `current` is the pages so far, `more()` asks for the next one, and `next` says
 * where it starts. The source, the options and the rest of what it gives are those of `resource`.
 */
export function pages<P, C>(
  fetcher: (context: PageContext<C>) => Promise<P>,
  options: PagesOptions<P, C, never> & { initial: NoInfer<P>[] },
): Pages<P, P[], never>;
export function pages<P, C>(
  fetcher: (context: PageContext<C>) => Promise<P>,
  options: PagesOptions<P, C, never>,
): Pages<P, P[] | undefined, never>;
export function pages<S, P, C>(
  source: () => S,
  fetcher: (source: Exclude<S, ResourceIdle>, context: PageContext<C>) => Promise<P>,
  options: PagesOptions<P, C, Exclude<S, ResourceIdle>> & { initial: NoInfer<P>[] },
): Pages<P, P[], Exclude<S, ResourceIdle>>;
export function pages<S, P, C>(
  source: () => S,
  fetcher: (source: Exclude<S, ResourceIdle>, context: PageContext<C>) => Promise<P>,
  options: PagesOptions<P, C, Exclude<S, ResourceIdle>>,
): Pages<P, P[] | undefined, Exclude<S, ResourceIdle>>;
export function pages(first: any, second: any, third?: any): Pages<any, any, any> {
  return new Pages(first, second, third);
}

/** The page of a bound list: the type that its call carries, or `unknown`. */
type PageOf<S> = [Carried<S>] extends [never] ? unknown : Carried<S>;

/**
 * The `pages` that `bindPages(client)` gives: `pages<Page>(() => ({ url: '/pages' }), { next })`. The source gives
 * the call of the first page, and `next` the call of the page after the one that it is given.
 */
export interface BoundPages<Call> {
  /** The type of a page is the one that the call carries. Two type parameters, for the reason that `BoundResource` has. */
  <S extends Call | ResourceIdle, I extends PageOf<S>[] | undefined>(
    source: () => S,
    options: Omit<PagesOptions<PageOf<S>, Call, Exclude<S, ResourceIdle>>, 'initial'> & { initial?: I },
  ): Pages<PageOf<S>, undefined extends I ? PageOf<S>[] | undefined : PageOf<S>[], Exclude<S, ResourceIdle>>;
  /** The type of a page is named: `pages<Page>(() => '/pages', { next })`. */
  <P>(source: () => Call | ResourceIdle, options: PagesOptions<P, Call, Call> & { initial: NoInfer<P>[] }): Pages<P, P[], Call>;
  <P>(source: () => Call | ResourceIdle, options: PagesOptions<P, Call, Call>): Pages<P, P[] | undefined, Call>;
}

/** Makes `bindPages` of the `pages` of a package, as `bindWith` does for `resource`. Not for apps. */
export function bindPagesWith(pages: (...args: any[]) => Pages<any, any, any>) {
  return <Call = any>(client: ResourceClient<Call>): BoundPages<Call> =>
    ((source: () => unknown, options: PagesOptions<unknown, Call, any>) => {
      const [followed, given] = boundTo(client, source, options);
      return pages(followed, (first: Call, { cursor = first, signal }: PageContext<Call>) => client.send(cursor, { signal }), given);
    }) as BoundPages<Call>;
}

/**
 * A `pages` for an HTTP client, as `bindResource` is a `resource` for one: a cursor is the call of a page.
 * `export const pages = bindPages(fetchClient({ baseURL: '/api' }))`.
 */
export const bindPages = /* @__PURE__ */ bindPagesWith(pages);
