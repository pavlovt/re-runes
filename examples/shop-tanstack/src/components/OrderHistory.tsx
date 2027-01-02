import { useQuery } from '@tanstack/react-query';
import { shop } from '../shop/instance.rune';
import { ordersQuery, useSession } from '../shop/queries';

export function OrderHistory() {
  const { orders } = shop;
  const { user } = useSession();
  // Nothing is asked before the customer has signed in.
  const history = useQuery({ ...ordersQuery(user?.id ?? '', orders.filter), enabled: user !== null });
  if (!user) return null;

  return (
    <section aria-label="Orders">
      <button onClick={() => orders.show(orders.filter === 'all' ? 'open' : 'all')}>showing {orders.filter}</button>
      {history.isPending ? <p>Loading…</p> : null}
      <ul aria-busy={history.isPlaceholderData} style={{ opacity: history.isPlaceholderData ? 0.5 : 1 }}>
        {history.data?.map((order) => (
          <li key={order.id}>
            {order.id}: {order.total} €
          </li>
        ))}
      </ul>
    </section>
  );
}
