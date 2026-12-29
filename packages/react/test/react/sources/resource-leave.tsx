import { startTransition, useEffect, useState } from 'react';
import { cart, route } from './resource-leave.rune';

function Cart() {
  return <p>{cart.current ?? 'loading'}</p>;
}

export function App() {
  return route.path === '/cart' ? <Cart /> : <p>home</p>;
}

export const go: { inTransition?: (path: string) => void } = {};

/** The route is React state, changed in a transition, as many routers do. */
export function Routed() {
  const [path, setPath] = useState('/cart');
  useEffect(() => {
    go.inTransition = (next) => startTransition(() => setPath(next));
  }, []);
  return path === '/cart' ? <Cart /> : <p>home</p>;
}
