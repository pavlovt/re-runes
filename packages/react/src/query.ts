// TanStack Query as state: a query or a mutation whose options are a function, so
// that the state they read re-points them, and whose result is read like any other
// state, in a component, a $derived or an $effect.
//
// Only what every framework adapter of TanStack Query is built on is used here: the
// observers' constructor, `getCurrentResult`, `subscribe`, `setOptions` and
// `mutate`, and `QueryClient.invalidateQueries`. Options go through untouched, the
// types are TanStack's own, and the result's fields are taken from the result
// itself, so that new options and fields need no change here.

import {
  MutationObserver,
  QueryObserver,
  type DefaultError,
  type MutateOptions,
  type MutationObserverOptions,
  type MutationObserverResult,
  type QueryClient,
  type QueryKey,
  type QueryObserverOptions,
  type QueryObserverResult,
} from '@tanstack/react-query';
import {
  computed,
  graphEffect,
  untrack,
  SERVER,
  effect,
  effectRoot,
  hasOwner,
  inModule,
  raw,
  snapshot,
} from '@re-runes/core';
import { isRendering, isServerRenderDispatcher } from './react/render';
import { serverRenderCheck } from './react/request';

declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

serverRenderCheck();

let defaultClient: QueryClient | undefined;
let warnedShared = false;

/** The client for queries and mutations that do not name their own `client`. */
export function setQueryClient(client: QueryClient | undefined): void {
  if (client !== defaultClient) warnedShared = false;
  defaultClient = client;
}

interface WithClient {
  /** The client to use in place of the one given to `setQueryClient`. */
  client?: QueryClient;
}

function clientOf(options: WithClient): QueryClient {
  const client = options.client ?? defaultClient;
  if (DEV && SERVER && !options.client && client && !warnedShared && isServerRenderDispatcher() && !inModule()) {
    warnedShared = true;
    console.warn(
      're-runes: a server render read the client that setQueryClient() set. It is shared by every ' +
        'request, so what one request puts in it can show in the page of another. On the server, ' +
        'give `client` in the options of the query, from a client made for each request.',
    );
  }
  if (!client) {
    throw new Error(
      're-runes: this query has no QueryClient. Call setQueryClient(client) once, or give `client` ' +
        'in its options.',
    );
  }
  return client;
}

/**
 * Starts the effects that keep `observer` up to date: with what is creating them, a
 * component through useFactory or an effect, or else for as long as the module
 * lives. On the server nothing is started, so nothing is fetched or kept: the
 * result is what the client held when the query was created.
 */
function follow(start: () => void, what: string): void {
  if (SERVER) return;
  if (hasOwner()) start();
  else {
    // At module level, a query lives as long as the module. In a render it would
    // be made again on every render, and none of them would ever stop.
    if (DEV && isRendering()) {
      console.warn(
        `re-runes: ${what}() was called while a component was rendering, outside useFactory, so ` +
          'it is never stopped and a new one is made on every render. Use useFactory(() => ' +
          `${what}(…)) in the component.`,
      );
    }
    effectRoot(start);
  }
}

/**
 * Passes what `read` gives to `apply` now, and again whenever what it read changes.
 * It runs as soon as the state is written, not at the next commit as the effects of
 * a component do, so that `mutate` in the handler that changed the state has the new
 * options. `first` is what the options already were, which is not applied again.
 */
function keepCurrent<T>(next: () => T, first: T, apply: (value: T) => void): void {
  effect(() => {
    let applied = first;
    return graphEffect(() => {
      const value = next();
      if (Object.is(value, applied)) return;
      applied = value;
      untrack(() => apply(value));
    });
  });
}

/**
 * Keeps `set` up to date with `observer`. The result may have changed between the
 * render that made the observer and this subscription, or while an <Activity> hid
 * the component, and a mutation observer does not read it again when it is
 * subscribed to, so it is read here.
 */
function subscribeAndRead<R>(
  observer: { subscribe(listener: (result: R) => void): () => void; getCurrentResult(): R },
  set: (result: R) => void,
): () => void {
  return untrack(() => {
    const stop = observer.subscribe(set);
    // Not while a component renders (a query made there is misused, and warned of):
    // shared state may not be written then, and what changes arrives through `set`.
    if (!isRendering()) set(observer.getCurrentResult());
    return stop;
  });
}

function sameResult(a: object, b: object): boolean {
  if (Object.is(a, b)) return true;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
  );
}

/**
 * A result held in state, and a plain object with a getter for each of its fields,
 * which is what components, `useFactory` and React Compiler know how to follow.
 * Fields in `own` are kept as they are.
 */
function held<R extends object>(first: R, own: object) {
  const result = raw(first);
  const fields: Record<string, unknown> = {};
  const define = (next: R) => {
    for (const key of Object.keys(next)) {
      if (key in fields) continue;
      Object.defineProperty(fields, key, {
        enumerable: true,
        get: () => (result.get() as Record<string, unknown>)[key],
      });
    }
  };
  Object.defineProperties(fields, {
    ...Object.getOwnPropertyDescriptors(own),
    result: { enumerable: true, get: () => result.get() },
  });
  define(first);
  return {
    fields,
    // A result may come to have fields that the first one did not.
    set(next: R) {
      define(next);
      // Not written when it says the same, so that reading it again changes nothing:
      // a mutation builds a new result object each time it is subscribed to.
      if (!sameResult(untrack(() => result.get()), next)) result.set(next);
    },
  };
}

export type CreateQueryOptions<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
> = QueryObserverOptions<TQueryFnData, TError, TData, TQueryFnData, TQueryKey> & WithClient;

export type QueryState<TData = unknown, TError = DefaultError> = QueryObserverResult<TData, TError> & {
  /** The whole result, as TanStack Query gives it. */
  readonly result: QueryObserverResult<TData, TError>;
  /** What this is built on, for what it does not cover. */
  readonly observer: QueryObserver<unknown, TError, TData, unknown, QueryKey>;
};

/**
 * A query whose options are read in an effect: when state that `options` reads
 * changes, the query follows, with a new key, `enabled` or anything else. Call it
 * in a rune file, in a factory, or in a component through `useFactory`.
 */
export function createQuery<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(options: () => CreateQueryOptions<TQueryFnData, TError, TData, TQueryKey>): QueryState<TData, TError> {
  // The key is kept by TanStack Query, so it gets a plain copy of any state in it.
  // Computed, so that starting the query does not read the options again unless
  // state they read has changed since.
  const read = computed(() => {
    const { client, ...rest } = options();
    return { client, options: { ...rest, queryKey: snapshot(rest.queryKey) } };
  });
  const first = untrack(() => read.get());
  const observer = new QueryObserver(clientOf(first), first.options);
  const { fields, set } = held(observer.getCurrentResult(), { observer });

  follow(() => {
    effect(() => subscribeAndRead(observer, set));
    keepCurrent(() => read.get(), first, ({ options }) => {
      observer.setOptions(options);
      set(observer.getCurrentResult());
    });
  }, 'createQuery');

  return fields as unknown as QueryState<TData, TError>;
}

export type CreateMutationOptions<
  TData = unknown,
  TError = DefaultError,
  TVariables = void,
  TOnMutateResult = unknown,
> = MutationObserverOptions<TData, TError, TVariables, TOnMutateResult> &
  WithClient & {
    /**
     * The keys of the queries to invalidate when the mutation succeeds, after
     * `onSuccess`. The mutation is pending until they have been fetched again.
     */
    invalidates?: readonly QueryKey[] | ((data: TData, variables: TVariables) => readonly QueryKey[]);
  };

type Mutate<TData, TError, TVariables, TOnMutateResult> = (
  variables: TVariables,
  options?: MutateOptions<TData, TError, TVariables, TOnMutateResult>,
) => void;

type MutateAsync<TData, TError, TVariables, TOnMutateResult> = (
  variables: TVariables,
  options?: MutateOptions<TData, TError, TVariables, TOnMutateResult>,
) => Promise<TData>;

export type MutationState<
  TData = unknown,
  TError = DefaultError,
  TVariables = void,
  TOnMutateResult = unknown,
> = Omit<MutationObserverResult<TData, TError, TVariables, TOnMutateResult>, 'mutate'> & {
  /** Runs the mutation with a plain copy of `variables`. A failure shows in `error`. */
  readonly mutate: Mutate<TData, TError, TVariables, TOnMutateResult>;
  /** As `mutate`, and gives the data, or the error by rejecting. */
  readonly mutateAsync: MutateAsync<TData, TError, TVariables, TOnMutateResult>;
  /** The whole result, as TanStack Query gives it. */
  readonly result: MutationObserverResult<TData, TError, TVariables, TOnMutateResult>;
  /** What this is built on, for what it does not cover. */
  readonly observer: MutationObserver<TData, TError, TVariables, TOnMutateResult>;
};

/**
 * A mutation whose options are read in an effect. `mutate` sends a plain copy of
 * the variables, so a `$state` object can be given as it is.
 */
export function createMutation<
  TData = unknown,
  TError = DefaultError,
  TVariables = void,
  TOnMutateResult = unknown,
>(
  options: () => CreateMutationOptions<TData, TError, TVariables, TOnMutateResult>,
): MutationState<TData, TError, TVariables, TOnMutateResult> {
  const read = computed(() => {
    const { client, invalidates, onSuccess, ...rest } = options();
    return { client, invalidates, onSuccess, rest };
  });
  const first = untrack(() => read.get());
  const client = clientOf(first);
  const withInvalidates = ({
    invalidates,
    onSuccess,
    rest,
  }: ReturnType<typeof read.get>): MutationObserverOptions<TData, TError, TVariables, TOnMutateResult> => {
    if (!invalidates) return { ...rest, onSuccess };
    return {
      ...rest,
      // Whatever TanStack Query passes is passed on: its arguments differ between versions.
      onSuccess: async (data: TData, variables: TVariables, ...more: unknown[]) => {
        await (onSuccess as ((...args: unknown[]) => unknown) | undefined)?.(data, variables, ...more);
        const keys = typeof invalidates === 'function' ? invalidates(data, variables) : invalidates;
        // The keys are kept by TanStack Query, so they are plain copies of any state in them.
        await Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey: snapshot(queryKey) })));
      },
    };
  };
  const observer = new MutationObserver(client, withInvalidates(first));
  const mutateAsync: MutateAsync<TData, TError, TVariables, TOnMutateResult> = (variables, options) =>
    observer.mutate(snapshot(variables), options);
  const { fields, set } = held(observer.getCurrentResult(), {
    observer,
    mutate: ((variables, options) => {
      mutateAsync(variables, options).catch(() => {});
    }) satisfies Mutate<TData, TError, TVariables, TOnMutateResult>,
    mutateAsync,
  });

  follow(() => {
    effect(() => subscribeAndRead(observer, set));
    keepCurrent(
      () => read.get(),
      first,
      (next) => observer.setOptions(withInvalidates(next)),
    );
  }, 'createMutation');

  return fields as unknown as MutationState<TData, TError, TVariables, TOnMutateResult>;
}
