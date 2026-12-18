import { shop } from '../shop/instance.rune';

export function Header() {
  const { cart, session } = shop;

  return (
    <header>
      <h1>Shop</h1>
      <span data-testid="cart-count">Cart ({cart.count})</span>{' '}
      {session.user ? (
        <>
          <span data-testid="user">{session.user.name}</span>{' '}
          <button onClick={() => void session.signOut()}>Sign out</button>
        </>
      ) : (
        <button onClick={() => void session.signIn()}>Sign in</button>
      )}
    </header>
  );
}
