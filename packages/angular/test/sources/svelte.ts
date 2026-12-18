// The shared state, classes and views of the Svelte rune samples (sveltejs/svelte,
// packages/svelte/tests/runtime-runes/samples, MIT), written for Angular. Each one is named
// after its sample and has the body of the React and Vue ports. A view is what a component
// would show: the text of each node, and the handler of each button, read through a
// `computed`, as a template reads signals.
import { computed } from '@angular/core';
import { $derived, $effect, $state } from '@re-runes/angular';

export const log: unknown[] = [];

type Node = { text: () => string | number; click?: () => unknown };
export const button = (click: () => unknown, text: () => string | number): Node => ({ click, text });
export const node = (text: () => string | number): Node => ({ text });

export function view(nodes: Node[]) {
  const clickable = nodes.filter((n) => n.click);
  return {
    buttons: computed(() => clickable.map((n) => String(n.text()))),
    text: computed(() => nodes.map((n) => String(n.text())).join('')),
    click: (i: number) => clickable[i]!.click!(),
  };
}

// proxy-nested: a state object held in another one.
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

// class-state-public-private. Changed: the private field is `#secret`, not `#count`: the
// compiler keeps a public rune field in a private field of the same name.
export class Both {
  count = $state(0);
  #secret = $state(0);
  increment = () => (this.#secret += 1);
  get secretCount() {
    return this.#secret;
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

/** Makes a `WithEffect` under an owner (call it in an injection context: `$effect.pre` needs one). */
export function makeWithEffect(initial: number): [WithEffect, () => void] {
  let made!: WithEffect;
  const dispose = $effect.root(() => {
    made = new WithEffect(initial);
  });
  return [made, dispose];
}

// derived-read-outside-reaction: a getter in `Item`, as in the other ports.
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

// ---- views

export function proxyState() {
  const object = $state({ count: 0 });
  return view([button(() => (object.count += 1), () => `clicks: ${object.count}`)]);
}

export function proxyArray() {
  const array = $state([1, 2, 3]);
  const sum = $derived(array.reduce((a, b) => a + b, 0));
  return view([
    button(() => array.push(array.length + 1), () => `${array.join(' + ')} = ${sum}`),
    button(() => (array.length = 1), () => 'clear'),
    button(() => array.reverse(), () => 'reverse'),
    node(() => array.join('')),
    node(() => `array[1]: ${array[1] ?? ''}`),
  ]);
}

type Pong = { ping: { pong: { ping: { pong: { pang: string } } } }; pang: string };

export function proxyCyclical() {
  const pong = ping.pong as Pong;
  return view([button(() => (ping.pong!.pang = 'goodbye!'), () => pong.ping.pong.ping.pong.pang)]);
}

// An object that holds itself, given to `$state` as it is (it overflowed the stack once).
export function proxyCyclicalRaw() {
  const start: { pong?: { ping: unknown; pang: string } } = {};
  start.pong = { ping: start, pang: 'hello!' };
  const ping = $state(start);
  const pong = ping.pong as Pong;
  return view([button(() => (ping.pong!.pang = 'goodbye!'), () => pong.ping.pong.ping.pong.pang)]);
}

export function proxyDeep() {
  const object = $state({ foo: { bar: { baz: 1 } } });
  return view([
    button(() => (object.foo.bar.baz += 1), () => object.foo.bar.baz),
    button(() => (object.foo.bar = { baz: object.foo.bar.baz * 2 }), () => 'double'),
  ]);
}

export function proxyNested() {
  return view([button(() => (inner.count += 1), () => `clicks: ${outerState.outer.inner.count}`)]);
}

export function proxyNotShared() {
  const obj = { count: 0 };
  const a = $state(obj);
  const b = $state(obj);
  return view([button(() => (a.count += 1), () => a.count), button(() => (b.count += 1), () => b.count)]);
}

export function stateDeleteProperty() {
  const numbers = $state<Record<string, number>>({ a: 1, b: 2, c: 3 });
  return view([
    button(() => (numbers.b = 2), () => 'set'),
    button(() => delete numbers.b, () => 'delete'),
    node(() => Object.keys(numbers).join(',')),
    node(() => JSON.stringify(numbers)),
  ]);
}

export function stateUndefined() {
  let foo = $state<string>();
  return view([button(() => (foo = 'foo'), () => foo ?? '')]);
}

export function stateSnapshot() {
  const items = $state([{ a: 0 }]);
  const start = $state.snapshot(items);
  return {
    start: JSON.stringify(start),
    ...view([button(() => items.push({ a: items.length }), () => JSON.stringify(structuredClone($state.snapshot(items))))]),
  };
}

export function derivedCascade() {
  let shouldShow01 = $state(false);
  const der1 = $derived(shouldShow01);
  // der2 must depend on der1 and its output shouldn't change
  const der2 = $derived(typeof der1 === 'string');
  const der3 = $derived(der2 ? '1' : '0');
  // der3 must be read before der1
  const der4 = $derived(der3 + (der1 ? '1' : '0'));
  return view([button(() => (shouldShow01 = true), () => der4)]);
}

export function derivedCleanupOldValue() {
  let count = $state(1);
  const squared = $derived(count * count);
  $effect(() => {
    log.push(`count: ${count}`);
    return () => {
      log.push(`squared: ${squared}`);
    };
  });
  return view([
    button(() => count++, () => 'increment'),
    node(() => `count: ${count}`),
    node(() => (count % 2 === 0 ? `squared: ${squared}` : '')),
  ]);
}

// The sample destructures the derived, which re-runes does not allow: it reads a key.
export function derivedDependencies() {
  let data = $state<{ event?: { author: string; body: string } }>({
    event: { author: 'John Doe', body: 'Body' },
  });
  const event = $derived(data.event);
  return view([
    node(() => (event ? event.author + event.body : '')),
    button(() => (data = {}), () => 'hide'),
    button(() => (data = { event: { author: 'John Doe', body: 'Body' } }), () => 'show'),
  ]);
}

export function derivedDependencies2() {
  let a = $state(true);
  let b = $state<{ c: boolean } | null>({ c: true });
  const x = $derived(b);
  return view([
    button(() => (a = !a), () => 'toggle a'),
    button(() => (b = b ? null : { c: true }), () => 'toggle b'),
    node(() => (x ? `${String(a)}/${String(x.c)}/${String(x.c)}` : '')),
  ]);
}

export function derivedDisconnect() {
  const items = [
    { id: 1, name: 'a' },
    { id: 2, name: 'b' },
    { id: 3, name: 'c' },
    { id: 4, name: 'd' },
  ];
  let currentId = $state(1);
  const currentItem = $derived(items.find((item) => item.id === currentId));
  let visible = $state(true);
  return {
    name: computed(() => (visible ? `Name: ${currentItem!.name}` : '')),
    ...view([
      ...items.map((item) => button(() => (currentId = item.id), () => (visible ? item.name : ''))),
      button(() => (visible = !visible), () => 'Show / Hide'),
    ]),
  };
}

export function derivedStaleValue() {
  let count = $state(0);
  const derived = $derived(Math.floor(count / 2));
  const derived2 = $derived(derived * 2);
  $effect(() => {
    log.push(derived2);
  });
  return view([button(() => (count += 1), () => `clicks: ${count}`)]);
}

export function derivedWriteReadWriteRead() {
  let x = $state(1);
  let y = $state(1);
  const z = $derived(x * y);
  return view([
    button(() => {
      x = 0;
      // Reading a derived and then setting another source that makes the same value
      // must not stop what shows it from updating.
      z;
      y = 0;
    }, () => z),
  ]);
}

export function derivedDirect() {
  let count = $state(0);
  const double = $derived(count * 2);
  return view([button(() => count++, () => double)]);
}

export function derivedFn() {
  let count = $state(0);
  const double = $derived.by(() => count * 2);
  return view([button(() => count++, () => double)]);
}

export function derivedProxy() {
  let count = $state(0);
  const double = $derived({
    get value() {
      return count * 2;
    },
    set value(c: number) {
      count = c / 2;
    },
  });
  return view([
    button(() => count++, () => `${count} / ${double.value}`),
    button(() => (double.value += 2), () => `${count} / ${double.value}`),
  ]);
}

export const classCounter = () => view([button(() => counter.count++, () => counter.count)]);
export const classMultiply = () => view([button(() => (counter.count *= 2), () => counter.count)]);
export const classDerived = () => view([button(() => doubler.count++, () => doubler.count), node(() => `doubled: ${doubler.doubled}`)]);
export const classProxy = () => view([button(() => boxed.count.count++, () => boxed.count.count)]);
export const classPrivate = () => view([button(() => privateCounter.count++, () => privateCounter.count)]);
export const classPublicPrivate = () => view([button(() => both.count++, () => both.count), button(both.increment, () => both.secretCount)]);
export const classDeepUpdate = () =>
  view([
    button(() => deep.container.count++, () => `${deep.container.count} / ${deep.privateCount}`),
    button(() => deep.increment(), () => `${deep.container.count} / ${deep.privateCount}`),
  ]);
export const classConstructor = () => view([button(assigned.increment, () => assigned.doubled)]);
export const derivedReadOutsideReaction = () =>
  view([button(bump, () => '+1'), button(addNumber, () => 'add number'), node(() => shown.products.join(', '))]);
