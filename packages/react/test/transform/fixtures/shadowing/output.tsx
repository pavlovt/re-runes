import { update as $$update, useStateRune, useRuneScope, withRunes as $$withRunes } from "@re-runes/react/internal";
const useShadow$ = Shadow$;
export const Shadow = $$withRunes(function Shadow($$arg0: {
  items: number[];
}) {
  return useShadow$($$arg0);
});
function lookalike($state: (v: number) => number) {
  return $state(1);
}
function Shadow$({
  items
}: {
  items: number[];
}) {
  const $$scope = useRuneScope();
  const count = useStateRune($$scope, 0);
  const pair = useStateRune($$scope, {
    a: 1,
    b: 2
  });
  // Destructuring copies the values once; the copies are not reactive.
  const {
    a,
    b
  } = pair.get();
  return <ul>
      {items.map(count => <li key={count}>{count}</li>)}
      <li onClick={() => {
      const signal = (n: number) => n;
      let count = signal(1);
      count++;
      return count;
    }}>
        {count.get()} {a} {b} {lookalike(String.length ? v => v : v => v)}
      </li>
      <li onClick={() => $$update(count, 1)}>next</li>
    </ul>;
}
