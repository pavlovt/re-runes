import { QueryCache, QueryClient, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { failures } from './failures.rune';
import { shop } from './instance.rune';

// No retries, so that a failed request shows its error at once, as it does in the other example. The other
// defaults stay, among them refetching a stale query when the window gets focus: the other example does not.
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
  // One place for every query that failed, so no component watches for errors on its own.
  queryCache: new QueryCache({
    onError: (_error, query) => {
      failures.message = `Could not load: ${query.queryKey[0]}`;
    },
  }),
});

export const productsQuery = queryOptions({
  queryKey: ['products'],
  queryFn: ({ signal }) => api.products(signal),
  staleTime: 60_000,
});

export const productQuery = (id: string) =>
  queryOptions({
    queryKey: ['product', id],
    queryFn: ({ signal }) => api.product(id, signal),
    staleTime: 60_000,
  });

export const sessionQuery = queryOptions({
  queryKey: ['session'],
  queryFn: ({ signal }) => api.me(signal),
  staleTime: Infinity,
});

// The key has the user's id: another user is another key, never the first one's list.
export const ordersQuery = (userId: string, filter: 'all' | 'open') =>
  queryOptions({
    queryKey: ['orders', userId, filter],
    queryFn: ({ signal }) => api.orders(filter, signal),
    staleTime: 30_000,
    // The list of the filter before stays while the next one loads, and never the one of another user.
    placeholderData: (previous, query) => (query?.queryKey[1] === userId ? previous : undefined),
  });

// Who is signed in is server data here, so it is a query, and signing in and out are mutations.
export function useSession() {
  const client = useQueryClient();
  const session = useQuery(sessionQuery);
  const signIn = useMutation({
    mutationFn: () => api.signIn(),
    onSuccess: (user) => client.setQueryData(sessionQuery.queryKey, user),
  });
  const signOut = useMutation({
    mutationFn: () => api.signOut(),
    onSuccess: () => {
      client.setQueryData(sessionQuery.queryKey, null);
      // The orders, the cart and the form are the user's: drop them, so that nobody who signs in next finds them.
      client.removeQueries({ queryKey: ['orders'] });
      shop.cart.clear();
      shop.checkout.reset();
    },
  });
  return { user: session.data ?? null, signIn: signIn.mutate, signOut: signOut.mutate };
}
