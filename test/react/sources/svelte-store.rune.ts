// Shared state and classes of the Svelte rune samples, written for re-runes. Each one
// is named after the sample it comes from (sveltejs/svelte,
// packages/svelte/tests/runtime-runes/samples, MIT).
import { $derived, $state, $effect } from '@re-runes/react';

// proxy-nested: a state object held in another one. Made here, where it is live: in a
// component, what render reads of `inner` is a snapshot, and a snapshot put into new
// state becomes a copy (as `$state.snapshot` does in Svelte).
export const inner = $state({ count: 0 });
export const outerState = $state({ outer: { inner } });

// proxy-cyclical: a state object that holds itself.
export const ping = $state<{ pong?: { ping: unknown; pang: string } }>({});
ping.pong = { ping, pang: 'hello!' };

// state-update: `++` and `+=` give the value, on state and on a property of state.
let x = $state(0);
const o = $state({ x: 0 });
export const updates = [++x, x++, ++o.x, o.x++, (o.x += 2), (x += 2)];

// state-snapshot-array-holes
const holes = $state<boolean[]>([]);
holes[5] = true;
export const holeChecks = [2 in $state.snapshot(holes), 5 in $state.snapshot(holes)];

// state-snapshot-date
const dated = $state({ a: new Date() });
export const datedSnapshot = $state.snapshot(dated);
export const datedLive = dated;

// class-state, class-state-increment, class-state-init, class-state-proxy
export class Counter {
  count = $state(0);

  constructor(initial = 0) {
    this.count = initial;
  }
}
export const counter = new Counter();

export class Doubler {
  count = $state(0);
  doubled = $derived(this.count * 2);
}
export const doubler = new Doubler();

export class Boxed {
  count = $state<{ count: number }>({ count: 0 });
}
export const boxed = new Boxed();

// class-private-state
export class PrivateCounter {
  #count = $state(0);
  get count() {
    return this.#count;
  }
  set count(value: number) {
    this.#count = value;
  }
}
export const privateCounter = new PrivateCounter();

// class-state-public-private
export class Both {
  count = $state(0);
  #count = $state(0);
  increment = () => (this.#count += 1);
  get secretCount() {
    return this.#count;
  }
}
export const both = new Both();

// class-state-deep-update
export class Deep {
  container = $state({ count: -1 });
  #private = $state({ count: -1 });

  constructor(initial: number) {
    this.container.count = initial;
    this.#private.count = initial;
  }

  increment() {
    this.container.count += 1;
    this.#private.count += 1;
  }

  get privateCount() {
    return this.#private.count;
  }
}
export const deep = new Deep(0);

// class-state-constructor: runes assigned in the constructor.
export class Assigned {
  #count: number;
  doubled: number;

  constructor(initial: number) {
    this.#count = $state(initial);
    this.doubled = $derived(this.#count * 2);
  }

  increment = () => {
    this.#count++;
  };
}
export const assigned = new Assigned(10);

// class-state-effect: an `$effect.pre` in the constructor, before the field is set.
export const effectLog: number[] = [];
export class WithEffect {
  count = $state(0);
  constructor(initial: number) {
    $effect.pre(() => {
      effectLog.push(this.count);
    });
    this.count = initial;
  }
}

// derived-read-outside-reaction: deriveds of instances made in a derived.
// The sample has `this.product = $derived(multiplier * n)`, which re-runes rejects at
// compile time: a $derived field may not read state outside the object. A getter does.
export class Item {
  constructor(private readonly n: number) {}

  get product() {
    return factor.multiplier * this.n;
  }
}
export const numbers = $state([1, 2, 3]);
export const factor = $state({ multiplier: 1 });
export const bump = () => (factor.multiplier += 1);
const items = $derived(numbers.map((n) => new Item(n)));
const products = $derived(items.map((item) => item.product));
// A $derived cannot be exported; an object with a getter can.
export const shown = {
  get products() {
    return products;
  },
};
export function addNumber() {
  numbers.push(numbers.length + 1);
  // Load-bearing in the sample: reads the derived outside any reaction.
  products;
}

/** Makes a `WithEffect` under an owner, since an effect needs one outside a component. */
export function makeWithEffect(initial: number): [WithEffect, () => void] {
  let made!: WithEffect;
  const dispose = $effect.root(() => {
    made = new WithEffect(initial);
  });
  return [made, dispose];
}
