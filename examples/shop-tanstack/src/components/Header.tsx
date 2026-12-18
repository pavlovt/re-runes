import { useSession } from '../shop/queries';
import { shop } from '../shop/instance.rune';

export function Header() {
  const { cart } = shop;
  const { user, signIn, signOut } = useSession();

  return (
    <header>
      <h1>Shop</h1>
      <span data-testid="cart-count">Cart ({cart.count})</span>{' '}
      {user ? (
        <>
          <span data-testid="user">{user.name}</span> <button onClick={() => signOut()}>Sign out</button>
        </>
      ) : (
        <button onClick={() => signIn()}>Sign in</button>
      )}
    </header>
  );
}
