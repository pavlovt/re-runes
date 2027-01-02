// State for the hostile matrix (runes/hostile.test.tsx): one value that every kind of reader follows.
import { $derived, $effect, $state } from '@re-runes/react';
import { createSubscriber, keyed, persisted, ReactiveMap, resource } from '@re-runes/react/reactivity';

export const shared = $state({ n: 0 });

const doubled = $derived(shared.n * 2);

export const view = {
  get doubled() {
    return doubled;
  },
};

// A value read through getters, in fields of a class. It is state and not from outside: a change from
// outside before anything listens is one that nobody can hear of, and so the row of the time slices
// could not hold. `outside-held.test.tsx` has the values of `createSubscriber`.
const outside = () => {
  const subscribe = createSubscriber(() => {});
  return {
    get n() {
      subscribe();
      return shared.n;
    },
  };
};

export class Held {
  open = $state.raw(outside());
  #hidden = $state.raw(outside());
  #counted = $state.raw(outside());
  tripled = $derived.by(() => this.#counted.n * 3);
  get hidden() {
    return this.#hidden.n;
  }
}

export const held = new Held();

/** A function that reads other state for another argument: what stays 0, or `shared.n`. */
const still = $state({ n: 0 });
export const numberOf = (key: string) => (key === 'n' ? shared.n : still.n);

/** The same, read by what a factory makes for an argument. */
export const createNumberOf = (key: string) => ({
  get now() {
    return numberOf(key);
  },
});

/** Members of a family that hold `shared.n`: what is written to one reaches those that asked for it by its key. */
const memberOf = (key: string) =>
  resource(async () => numberOf(key), {
    initial: numberOf(key),
    staleTime: Infinity,
    follow: (member) => $effect.root(() => {
        $effect(() => member.set(numberOf(key)));
      }),
  });
export const members = keyed(memberOf);

/** A family that keeps none that nothing reads: each goes with its last reader. */
export const brief = keyed(memberOf, { max: 0 });

/** The same family where it is no export of its own: in an object, and given by a function. */
export const holders = { page: { user: members } };
export const membersOf = () => members;

/** `shared.n` by its key in a map. */
export const byKey = new ReactiveMap([['n', 0]]);
$effect.root(() => {
  $effect(() => void byKey.set('n', shared.n));
});

/** What each kind of reader shows for a value of `n`. */
export const shows = {
  module: (n: number) => n,
  derived: (n: number) => n * 2,
  localDerived: (n: number) => n + 100,
  effect: (n: number) => n,
  heldField: (n: number) => n,
  heldFactory: (n: number) => `${n} ${n * 3}`,
  heldList: (n: number) => n * 3,
  member: (n: number) => n,
  memberInObject: (n: number) => n,
  memberFromCall: (n: number) => n,
  memberBrief: (n: number) => n,
  memberKept: (n: number) => n,
  factoryOf: (n: number) => n,
  call: (n: number) => n,
  computedKey: (n: number) => n,
  mapKey: (n: number) => n,
} as const;

export const theme = persisted('hostile-theme', 'light');

export function reset() {
  shared.n = 0;
  byKey.set('n', 0);
  for (const member of [...members.values(), ...brief.values()]) member.set(0);
}
