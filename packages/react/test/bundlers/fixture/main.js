// A hook reading shared state that it only knows from a barrel.
import { cart } from './barrel.js';

export function useTotal() {
  return cart.items.length;
}
