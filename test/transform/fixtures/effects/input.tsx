import { useRef } from 'react';
import { $derived, $effect, $state, untrack } from '@re-runes/react';
import { cart } from './cart.rune';

export function Title({ title, user }: { title: string; user?: { name: string } }) {
  let clicks = $state(0);
  const heading = $derived(`${title} (${clicks})`);
  const input = useRef<HTMLInputElement>(null);

  function describe() {
    return `${heading}, ${cart.items.length} for ${user?.name}`;
  }

  $effect(() => {
    document.title = describe();
    return () => {
      document.title = '';
    };
  });

  $effect.pre(() => {
    input.current!.dataset.clicks = String(clicks);
  });

  $effect(() => {
    const seen = untrack(() => clicks);
    $effect(() => {
      console.log(seen, cart.items.length);
    });
  });

  return <input ref={input} onClick={() => clicks++} />;
}
