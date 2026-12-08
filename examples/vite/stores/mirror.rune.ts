// An effect that belongs to no component: it keeps a copy of the cart's size in
// the browser's storage. `$effect.root` would run on the server too, hence the check.
import { $effect } from '@re-runes/react';
import { totals } from './cart.rune';

if (typeof document !== 'undefined') {
  $effect.root(() => {
    $effect(() => {
      localStorage.setItem('cart-count', String(totals.count));
    });
  });
}
