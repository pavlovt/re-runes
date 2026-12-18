import { shop } from '../shop/instance.rune';

export function CheckoutForm() {
  const { checkout, session } = shop;
  if (checkout.orderId) return <p>Thank you! Your order is {checkout.orderId}.</p>;
  if (!session.signedIn) return <p>Sign in to place your order.</p>;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void checkout.place();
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
      {checkout.error && <p role="alert">{checkout.error}</p>}
      <button disabled={!checkout.canPlace}>{checkout.placing ? 'Placing…' : 'Place order'}</button>
    </form>
  );
}
