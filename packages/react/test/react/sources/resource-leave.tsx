import { cart, route } from './resource-leave.rune';

function Cart() {
  return <p>{cart.current ?? 'loading'}</p>;
}

export function App() {
  return route.path === '/cart' ? <Cart /> : <p>home</p>;
}
