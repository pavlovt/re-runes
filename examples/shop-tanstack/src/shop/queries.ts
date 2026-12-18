import { QueryClient, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

// No retries, so that a failed request shows its error at once, as it does in the other example. The other
// defaults stay, among them refetching a stale query when the window gets focus: the other example does not.
export const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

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

export const ordersQuery = (filter: 'all' | 'open') =>
  queryOptions({
    queryKey: ['orders', filter],
    queryFn: ({ signal }) => api.orders(filter, signal),
    staleTime: 30_000,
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
    onSuccess: () => client.setQueryData(sessionQuery.queryKey, null),
  });
  return { user: session.data ?? null, signIn: signIn.mutate, signOut: signOut.mutate };
}
