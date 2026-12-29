import { $state } from '@re-runes/react';
import { resource } from '@re-runes/react/reactivity';

export const route = $state({ path: '/cart' });
export const requests: AbortSignal[] = [];
export const cart = resource(
  ({ signal }) => {
    requests.push(signal);
    return Promise.resolve('two shirts');
  },
  { staleTime: Infinity },
);

/** As a sign-out does. */
export function leave() {
  route.path = '/';
  cart.clear();
}
