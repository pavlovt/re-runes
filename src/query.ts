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
import { untrack } from './core/graph';
import { SERVER } from './core/guard';
import { effect, effectRoot, hasOwner } from './core/owner';
import { raw, snapshot } from './core/proxy';
import { serverRenderCheck } from './react/request';

serverRenderCheck();

let defaultClient: QueryClient | undefined;

/** The client for queries and mutations that do not name their own `client`. */
export function setQueryClient(client: QueryClient | undefined): void {
  defaultClient = client;
}

interface WithClient {
  /** The client to use in place of the one given to `setQueryClient`. */
  client?: QueryClient;
}

function clientOf(options: WithClient): QueryClient {
  const client = options.client ?? defaultClient;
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
function follow(start: () => void): void {
  if (SERVER) return;
  if (hasOwner()) start();
  else effectRoot(start);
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
      result.set(next);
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
  const read = () => {
    const { client: _, ...rest } = options();
    return { ...rest, queryKey: snapshot(rest.queryKey) };
  };
  const observer = new QueryObserver(clientOf(untrack(options)), untrack(read));
  const { fields, set } = held(observer.getCurrentResult(), { observer });

  follow(() => {
    effect(() => untrack(() => observer.subscribe(set)));
    effect(() => {
      const next = read();
      untrack(() => {
        observer.setOptions(next);
        set(observer.getCurrentResult());
      });
    });
  });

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
  const client = clientOf(untrack(options));
  const read = (): MutationObserverOptions<TData, TError, TVariables, TOnMutateResult> => {
    const { client: _, invalidates, onSuccess, ...rest } = options();
    if (!invalidates) return { ...rest, onSuccess };
    return {
      ...rest,
      // Whatever TanStack Query passes is passed on: its arguments differ between versions.
      onSuccess: async (data: TData, variables: TVariables, ...more: unknown[]) => {
        await (onSuccess as ((...args: unknown[]) => unknown) | undefined)?.(data, variables, ...more);
        const keys = typeof invalidates === 'function' ? invalidates(data, variables) : invalidates;
        await Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
      },
    };
  };
  const observer = new MutationObserver(client, untrack(read));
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
    effect(() => untrack(() => observer.subscribe(set)));
    effect(() => {
      const next = read();
      untrack(() => observer.setOptions(next));
    });
  });

  return fields as unknown as MutationState<TData, TError, TVariables, TOnMutateResult>;
}
