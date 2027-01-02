import { shop } from '../shop/instance.rune';

export function OrderHistory() {
  const { orders } = shop;
  const { history } = orders;
  if (!shop.session.signedIn) return null;

  return (
    <section aria-label="Orders">
      <button onClick={() => orders.show(orders.filter === 'all' ? 'open' : 'all')}>showing {orders.filter}</button>
      {history.loading && !history.current ? <p>Loading…</p> : null}
      <ul aria-busy={history.previous} style={{ opacity: history.previous ? 0.5 : 1 }}>
        {history.current?.map((order) => (
          <li key={order.id}>
            {order.id}: {order.total} €
          </li>
        ))}
      </ul>
    </section>
  );
}
