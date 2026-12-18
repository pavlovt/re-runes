// The shared state, classes and components of the Svelte rune samples (sveltejs/svelte,
// packages/svelte/tests/runtime-runes/samples, MIT), written for Vue. Each one is named
// after its sample. The components are render functions in a `*.rune.ts` file, as in the
// React port, so that a sample is one function with the same body; `<script setup>` is
// covered by components.test.ts.
import { defineComponent, h } from 'vue';
import { $derived, $effect, $state } from '@re-runes/vue';

export const log: unknown[] = [];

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

// class-state-public-private. Changed: the private field is `#secret`, not `#count`. The
// transform keeps a public rune field in a private field of the same name, so a class that
// has both is refused (see "already has a private" in transform.test.ts).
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

/** Makes a `WithEffect` under an owner, since an effect needs one outside a component. */
export function makeWithEffect(initial: number): [WithEffect, () => void] {
  let made!: WithEffect;
  const dispose = $effect.root(() => {
    made = new WithEffect(initial);
  });
  return [made, dispose];
}

// derived-read-outside-reaction: deriveds of instances made in a derived. The sample has
// `this.product = $derived(multiplier * n)`, which is an error here: a $derived field may
// not read state outside its object. A getter does.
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

// ---- components

const button = (onClick: () => unknown, text: string | number) => h('button', { onClick }, String(text));

export const ProxyState = defineComponent(() => {
  const object = $state({ count: 0 });
  return () => h('div', [button(() => (object.count += 1), `clicks: ${object.count}`)]);
});

export const ProxyArray = defineComponent(() => {
  const array = $state([1, 2, 3]);
  const sum = $derived(array.reduce((a, b) => a + b, 0));
  return () =>
    h('div', [
      button(() => array.push(array.length + 1), `${array.join(' + ')} = ${sum}`),
      button(() => (array.length = 1), 'clear'),
      button(() => array.reverse(), 'reverse'),
      ...array.map((n) => h('span', { key: n }, String(n))),
      h('strong', `array[1]: ${array[1] ?? ''}`),
    ]);
});

type Pong = { ping: { pong: { ping: { pong: { pang: string } } } }; pang: string };

export const ProxyCyclical = defineComponent(() => {
  const pong = ping.pong as Pong;
  return () => h('div', [button(() => (ping.pong!.pang = 'goodbye!'), pong.ping.pong.ping.pong.pang)]);
});

// An object that holds itself, given to `$state` as it is (it overflowed the stack once).
export const ProxyCyclicalRaw = defineComponent(() => {
  const start: { pong?: { ping: unknown; pang: string } } = {};
  start.pong = { ping: start, pang: 'hello!' };
  const ping = $state(start);
  const pong = ping.pong as Pong;
  return () => h('div', [button(() => (ping.pong!.pang = 'goodbye!'), pong.ping.pong.ping.pong.pang)]);
});

export const ProxyDeep = defineComponent(() => {
  const object = $state({ foo: { bar: { baz: 1 } } });
  return () =>
    h('div', [
      button(() => (object.foo.bar.baz += 1), object.foo.bar.baz),
      button(() => (object.foo.bar = { baz: object.foo.bar.baz * 2 }), 'double'),
    ]);
});

export const ProxyNested = defineComponent(() => {
  return () => h('div', [button(() => (inner.count += 1), `clicks: ${outerState.outer.inner.count}`)]);
});

export const ProxyNotShared = defineComponent(() => {
  const obj = { count: 0 };
  const a = $state(obj);
  const b = $state(obj);
  return () => h('div', [button(() => (a.count += 1), a.count), button(() => (b.count += 1), b.count)]);
});

export const StateDeleteProperty = defineComponent(() => {
  const numbers = $state<Record<string, number>>({ a: 1, b: 2, c: 3 });
  return () =>
    h('div', [
      button(() => (numbers.b = 2), 'set'),
      button(() => delete numbers.b, 'delete'),
      h('p', Object.keys(numbers).join(',')),
      h('p', JSON.stringify(numbers)),
    ]);
});

export const StateUndefined = defineComponent(() => {
  let foo = $state<string>();
  return () => h('div', [button(() => (foo = 'foo'), foo ?? '')]);
});

export const StateSnapshot = defineComponent(() => {
  const items = $state([{ a: 0 }]);
  // A setup runs once, as the sample's script does.
  const start = $state.snapshot(items);
  return () =>
    h('div', [
      h('span', { 'data-testid': 'start' }, JSON.stringify(start)),
      button(() => items.push({ a: items.length }), JSON.stringify(structuredClone($state.snapshot(items)))),
    ]);
});

export const DerivedCascade = defineComponent(() => {
  let shouldShow01 = $state(false);
  const der1 = $derived(shouldShow01);
  // der2 must depend on der1 and its output shouldn't change
  const der2 = $derived(typeof der1 === 'string');
  const der3 = $derived(der2 ? '1' : '0');
  // der3 must be read before der1
  const der4 = $derived(der3 + (der1 ? '1' : '0'));
  return () => h('div', [button(() => (shouldShow01 = true), der4)]);
});

export const DerivedCleanupOldValue = defineComponent(() => {
  let count = $state(1);
  const squared = $derived(count * count);
  $effect(() => {
    log.push(`count: ${count}`);
    return () => {
      log.push(`squared: ${squared}`);
    };
  });
  return () =>
    h('div', [
      button(() => count++, 'increment'),
      h('p', `count: ${count}`),
      count % 2 === 0 ? h('p', { id: 'squared' }, `squared: ${squared}`) : null,
    ]);
});

// The sample destructures the derived, which re-runes does not allow: it reads a key.
export const DerivedDependencies = defineComponent(() => {
  let data = $state<{ event?: { author: string; body: string } }>({
    event: { author: 'John Doe', body: 'Body' },
  });
  const event = $derived(data.event);
  return () =>
    h('div', [
      ...(event ? [h('h1', event.author), h('p', event.body)] : []),
      button(() => (data = {}), 'hide'),
      button(() => (data = { event: { author: 'John Doe', body: 'Body' } }), 'show'),
    ]);
});

export const DerivedDependencies2 = defineComponent(() => {
  let a = $state(true);
  let b = $state<{ c: boolean } | null>({ c: true });
  const x = $derived(b);
  return () =>
    h('div', [
      button(() => (a = !a), 'toggle a'),
      button(() => (b = b ? null : { c: true }), 'toggle b'),
      x ? h('span', `${String(a)}/${String(x.c)}/${String(x.c)}`) : null,
    ]);
});

export const DerivedDisconnect = defineComponent(() => {
  const items = [
    { id: 1, name: 'a' },
    { id: 2, name: 'b' },
    { id: 3, name: 'c' },
    { id: 4, name: 'd' },
  ];
  let currentId = $state(1);
  const currentItem = $derived(items.find((item) => item.id === currentId));
  let visible = $state(true);
  return () =>
    h('main', [
      ...(visible
        ? [
            h('div', `Current ID: ${currentId}`),
            h('div', { class: 'name' }, `Name: ${currentItem!.name}`),
            ...items.map((item) => h('div', { key: item.id }, [button(() => (currentId = item.id), item.name)])),
          ]
        : []),
      h('hr'),
      h('div', [button(() => (visible = !visible), 'Show / Hide')]),
    ]);
});

export const DerivedStaleValue = defineComponent(() => {
  let count = $state(0);
  const derived = $derived(Math.floor(count / 2));
  const derived2 = $derived(derived * 2);
  $effect(() => {
    log.push(derived2);
  });
  return () => h('div', [button(() => (count += 1), `clicks: ${count}`)]);
});

export const DerivedWriteReadWriteRead = defineComponent(() => {
  let x = $state(1);
  let y = $state(1);
  const z = $derived(x * y);
  return () =>
    h('div', [
      button(() => {
        x = 0;
        // Reading a derived and then setting another source that makes the same value
        // must not stop what shows it from updating.
        z;
        y = 0;
      }, z),
    ]);
});

export const DerivedDirect = defineComponent(() => {
  let count = $state(0);
  const double = $derived(count * 2);
  return () => h('div', [button(() => count++, double)]);
});

export const DerivedFn = defineComponent(() => {
  let count = $state(0);
  const double = $derived.by(() => count * 2);
  return () => h('div', [button(() => count++, double)]);
});

export const DerivedProxy = defineComponent(() => {
  let count = $state(0);
  const double = $derived({
    get value() {
      return count * 2;
    },
    set value(c: number) {
      count = c / 2;
    },
  });
  return () =>
    h('div', [
      button(() => count++, `${count} / ${double.value}`),
      button(() => (double.value += 2), `${count} / ${double.value}`),
    ]);
});

export const ClassCounter = defineComponent(() => () => h('div', [button(() => counter.count++, counter.count)]));

export const ClassMultiply = defineComponent(() => () => h('div', [button(() => (counter.count *= 2), counter.count)]));

export const ClassDerived = defineComponent(
  () => () => h('div', [button(() => doubler.count++, doubler.count), h('p', `doubled: ${doubler.doubled}`)]),
);

export const ClassProxy = defineComponent(
  () => () => h('div', [button(() => boxed.count.count++, boxed.count.count)]),
);

export const ClassPrivate = defineComponent(
  () => () => h('div', [button(() => privateCounter.count++, privateCounter.count)]),
);

export const ClassPublicPrivate = defineComponent(
  () => () => h('div', [button(() => both.count++, both.count), button(both.increment, both.secretCount)]),
);

export const ClassDeepUpdate = defineComponent(
  () => () =>
    h('div', [
      button(() => deep.container.count++, `${deep.container.count} / ${deep.privateCount}`),
      button(() => deep.increment(), `${deep.container.count} / ${deep.privateCount}`),
    ]),
);

export const ClassConstructor = defineComponent(() => () => h('div', [button(assigned.increment, assigned.doubled)]));

export const DerivedReadOutsideReaction = defineComponent(
  () => () => h('div', [button(bump, '+1'), button(addNumber, 'add number'), h('p', shown.products.join(', '))]),
);
