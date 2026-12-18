export type Product = { id: string; name: string; price: number };
export type User = { id: string; name: string };
export type Line = { productId: string; quantity: number };
export type Address = { street: string; city: string };
export type Order = { id: string; total: number; open: boolean };

async function json<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json() as Promise<T>;
}

export const api = {
  products: (signal?: AbortSignal) => fetch('/api/products', { signal }).then((r) => json<Product[]>(r)),
  product: (id: string, signal?: AbortSignal) => fetch(`/api/products/${id}`, { signal }).then((r) => json<Product>(r)),
  me: (signal?: AbortSignal) => fetch('/api/me', { signal }).then((r) => json<User | null>(r)),
  signIn: () => fetch('/api/session', { method: 'POST' }).then((r) => json<User>(r)),
  signOut: () => fetch('/api/session', { method: 'DELETE' }).then((r) => json<null>(r)),
  orders: (status: 'all' | 'open', signal?: AbortSignal) =>
    fetch(`/api/orders?status=${status}`, { signal }).then((r) => json<Order[]>(r)),
  placeOrder: (order: { lines: readonly Line[]; address: Address }) =>
    fetch('/api/orders', { method: 'POST', body: JSON.stringify(order) }).then((r) => json<{ id: string }>(r)),
};
