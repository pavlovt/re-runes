// A resource bound to an HTTP client: the source gives the call, and the client sends it.
import type { Cleanup } from './graph';
import { resource, type Resource, type ClientResourceOptions, type ResourceContext, type ResourceIdle, type ResourceOptions } from './resource';

/**
 * What `bindResource` takes: an HTTP client, or three lines around one. `Call` is what a source
 * gives, such as a URL, or an object with a URL and a query. It is plain data: it is the key of its
 * answer.
 */
export interface ResourceClient<Call = any> {
  /** Sends the call and gives the parsed answer. Pass `signal` on: it aborts when the source changes or the last reader goes. */
  send(call: Call, context: ResourceContext): Promise<unknown>;
  /**
   * For a client that keeps answers: called while something reads one of its resources, and
   * returns what ends it. `old()` marks the answers of that resource old, so that the one that is
   * shown is asked for again. `shown()` gives the call that it shows now, or `undefined`: a client
   * that drops by path or by tag compares with it.
   */
  follow?(old: () => void, shown: () => Call | undefined): Cleanup | void;
  /**
   * For a client that keeps answers and can drop one while nothing reads the resource: whether the
   * answer of `call`, which was asked for (or written) at `at` (`Date.now()`), is old. It is asked where
   * the resource decides whether to fetch, so that the first render already shows `loading`, before
   * `follow` runs. A render may ask, and may be thrown away: only answer, and change nothing. For a
   * list of pages `call` is that of the first page. It is never asked on a server.
   */
  isOld?(call: Call, at: number): boolean;
}

/** The type that a call carries in `~data`, as a typed client marks it. `never` when it carries none. */
export type Carried<S> = S extends { '~data'?: infer T } ? (unknown extends T ? never : T) : never;

/** What a bound resource holds: the type that its call carries, or else the type of `initial`. */
type Answer<S, I> = [Carried<S>] extends [never] ? (None<I> extends true ? unknown : I) : Carried<S>;

/** Whether there is no `initial`: `I` is then `unknown`, as nothing gave it, or `undefined`. */
type None<I> = unknown extends I ? true : [I] extends [undefined] ? true : false;

/**
 * The `resource` that `bindResource(client)` gives: `resource<Todo[]>(() => '/todos')`. The source
 * gives the call, or `undefined`, `null` or `false` for "do not fetch yet", and there is no fetcher.
 * The options and what it returns are those of `resource`.
 */
export interface BoundResource<Call> {
  /**
   * The type of the answer is the one that the call carries, or else that of `initial`, or `unknown`.
   * `I` has no default on purpose: with one, `resource<string>(…)` would name the call and not the
   * answer wherever a call can be a string. Two type parameters leave a single named type to the
   * signatures below.
   */
  <S extends Call | ResourceIdle, I>(
    source: () => S,
    options?: Omit<ResourceOptions<Answer<S, I>>, 'initial'> & { initial?: I },
  ): Resource<
    Answer<S, I>,
    None<I> extends true ? Answer<S, I> | undefined : Answer<S, I>,
    Exclude<S, ResourceIdle>
  >;
  /** The type of the answer is named: `resource<Todo[]>(() => '/todos', { initial: [] })`. */
  <T>(source: () => Call | ResourceIdle, options: ResourceOptions<T> & { initial: NoInfer<T> }): Resource<T, T, Call>;
  <T>(source: () => Call | ResourceIdle, options?: ResourceOptions<T>): Resource<T, T | undefined, Call>;
}

const isIdle = (value: unknown): value is ResourceIdle => value === undefined || value === null || value === false;

/** The source and the options of a bound resource, or of a bound list of pages: it hears what `client` calls old. */
export function boundTo<Call>(
  client: ResourceClient<Call>,
  source: () => unknown,
  options: ResourceOptions<any> | undefined,
): [source: () => unknown, options: ClientResourceOptions<any>] {
  /** What the source gave last: the call that the resource shows. */
  let shown: unknown;
  const follow = options?.follow;
  return [
    () => {
      shown = undefined;
      return (shown = source());
    },
    {
      ...options,
      name: options?.name ?? (source.name || undefined),
      follow:
        follow || client.follow
          ? (made: Resource<unknown>) => {
              const own = follow?.(made);
              let its: Cleanup | void;
              try {
                its = client.follow?.(
                  () => void made.invalidate(),
                  () => (isIdle(shown) ? undefined : (shown as Call)),
                );
              } catch (error) {
                // The one of the options has started: it is not left behind.
                own?.();
                throw error;
              }
              return () => {
                try {
                  own?.();
                } finally {
                  its?.();
                }
              };
            }
          : undefined,
      _isOld: client.isOld && ((call, at) => client.isOld!(call, at)),
    },
  ];
}

/**
 * Makes `bindResource` of the `resource` of a package. Not for apps: Vue and Angular have a
 * `resource` of their own, and each `reactivity` entry binds its own.
 */
export function bindWith(resource: (...args: any[]) => Resource<any, any, any>) {
  return <Call = any>(client: ResourceClient<Call>): BoundResource<Call> =>
    ((source: () => unknown, options?: ResourceOptions<unknown>) => {
      const [followed, given] = boundTo(client, source, options);
      return resource(followed, (call: Call, context: ResourceContext) => client.send(call, context), given);
    }) as BoundResource<Call>;
}

/**
 * A `resource` for an HTTP client: `export const resource = bindResource(fetchClient({ baseURL: '/api' }))`,
 * and then `resource<Todo[]>(() => ({ url: '/todos', query: { done: filter.done } }))`. A client is
 * an object with `send(call, { signal })`, so any library fits in three lines.
 */
export const bindResource = /* @__PURE__ */ bindWith(resource);
