/** What the three tests do with the store, and what is then on the page. */
import { asked, cart, logged, route, stopLog, twice, visitor } from './store.rune';

export const steps: [name: string, act: () => void, text: string][] = [
  ['deep state and a derived value', () => expectTotal(twice('shirt'), 2), '2 - closed true none'],
  ['a map and a field', () => ((cart.open = true), void cart.notes.set('shirt', 'blue')), '2 blue open true none'],
  ['a write while the page is another', () => written(cart.saved.begin().set(['written'])), '2 blue open true written'],
  ['the page is opened: the answer is fresh', () => void (route.path = '/saved'), '2 blue open true written'],
  ['the visitor goes', () => visitor.clear(), '2 blue open true asked'],
];

function expectTotal(found: number, total: number) {
  if (found !== total) throw new Error(`${found} in place of ${total}`);
}
function written(done: boolean) {
  if (!done) throw new Error('refused');
}

/** After the steps. */
export function ended() {
  stopLog();
  cart.add('lamp');
  return { asked, logged };
}
