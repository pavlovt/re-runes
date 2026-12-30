// A hook that reads what a plain file made with another package's entry for re-runes.
import { cart } from './entry-http.js';

export function useTotal() {
  return cart.items.length;
}
