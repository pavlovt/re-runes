import { $state } from '@re-runes/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../shop/api';
import { shop } from '../shop/instance.rune';
import { useSession } from '../shop/queries';

export function CheckoutForm() {
  const { cart, checkout } = shop;
  const { user } = useSession();
  const client = useQueryClient();
  const place = useMutation({
    mutationFn: api.placeOrder,
    onSuccess: async (order) => {
      checkout.placed(order.id);
      cart.clear();
      // The new order is on the server: fetch the lists again.
      await client.invalidateQueries({ queryKey: ['orders'] });
    },
  });

  if (checkout.orderId) return <p>Thank you! Your order is {checkout.orderId}.</p>;
  if (!user) return <p>Sign in to place your order.</p>;

  const canPlace = cart.count > 0 && checkout.filled && !place.isPending;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (canPlace) place.mutate({ lines: $state.snapshot(cart.lines), address: $state.snapshot(checkout.address) });
      }}
    >
      <input
        placeholder="Street"
        value={checkout.address.street}
        onChange={(event) => checkout.setAddress({ street: event.target.value })}
      />
      <input
        placeholder="City"
        value={checkout.address.city}
        onChange={(event) => checkout.setAddress({ city: event.target.value })}
      />
      {place.error && <p role="alert">{place.error.message}</p>}
      <button disabled={!canPlace}>{place.isPending ? 'Placing…' : 'Place order'}</button>
    </form>
  );
}
