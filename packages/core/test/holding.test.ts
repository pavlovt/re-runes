// @vitest-environment jsdom
// What a class instance holds in its rune fields and runs while it is followed (a `resource`, a
// `MediaQuery`, a class that holds one) runs while the holder is followed.
import { afterEach, expect, test, vi } from 'vitest';
import { effect, signal } from '../src/graph';
import { derivedField, field, proxy, proxyVersion, rawField, reactiveInstance, setRenderCheck } from '../src/proxy';

/** An instance that runs while followed, as `resource()` and the reactive built-ins do. */
class Ext {
  starts = 0;
  stops = 0;
  #s = reactiveInstance(this, () => {
    this.starts++;
    return () => {
      this.stops++;
    };
  });
}

/** An instance with a rune field that holds another instance. */
class Holder {
  #held = rawField<unknown>(this, 'held', new Ext());
  get held() {
    return this.#held.get() as any;
  }
  set held(value) {
    this.#held.set(value);
  }
  #n = field(this, 'n', 0);
  get n() {
    return this.#n.get();
  }
  set n(value) {
    this.#n.set(value);
  }
}

/** Follows `holder` as a component does, through its version. */
const follow = (holder: object) => effect(() => void proxyVersion(holder)!.get());

afterEach(() => setRenderCheck(() => false));

test('what is held starts with the first follower and stops with the last', () => {
  const holder = new Holder();
  const ext: Ext = holder.held;
  expect([ext.starts, ext.stops]).toEqual([0, 0]);
  const a = follow(holder);
  const b = follow(holder);
  expect([ext.starts, ext.stops]).toEqual([1, 0]);
  a();
  expect([ext.starts, ext.stops]).toEqual([1, 0]);
  b();
  expect([ext.starts, ext.stops]).toEqual([1, 1]);
});

test('an instance that is put in place of the held one: the old one stops, the new one starts', () => {
  const holder = new Holder();
  const old: Ext = holder.held;
  const stop = follow(holder);
  const next = new Ext();
  holder.held = next;
  expect([old.starts, old.stops, next.starts, next.stops]).toEqual([1, 1, 1, 0]);
  stop();
  expect([next.starts, next.stops]).toEqual([1, 1]);
});

test('an instance that is set while nothing follows the holder is started when it is followed', () => {
  const holder = new Holder();
  const next = new Ext();
  holder.held = next;
  expect(next.starts).toBe(0);
  const stop = follow(holder);
  expect(next.starts).toBe(1);
  stop();
});

test('a write to another field does not stop and start what is held', () => {
  const holder = new Holder();
  const ext: Ext = holder.held;
  const stop = follow(holder);
  holder.n = 1;
  holder.n = 2;
  expect([ext.starts, ext.stops]).toEqual([1, 0]);
  stop();
  expect([ext.starts, ext.stops]).toEqual([1, 1]);
});

test('a holder in a holder: what the inner one holds runs while the outer one is followed', () => {
  class Outer {
    #inner = rawField<unknown>(this, 'inner', new Holder());
    get inner(): Holder {
      return this.#inner.get() as Holder;
    }
    set inner(value: Holder) {
      this.#inner.set(value);
    }
  }
  const outer = new Outer();
  const ext: Ext = outer.inner.held;
  const stop = follow(outer);
  expect([ext.starts, ext.stops]).toEqual([1, 0]);

  // The inner holder gets another instance: the outer one is followed, and follows it.
  const next = new Ext();
  outer.inner.held = next;
  expect([ext.stops, next.starts]).toEqual([1, 1]);

  // The inner holder itself is replaced.
  const other = new Holder();
  const otherExt: Ext = other.held;
  outer.inner = other;
  expect([next.stops, otherExt.starts]).toEqual([1, 1]);
  stop();
  expect(otherExt.stops).toBe(1);
});

test('a $state field that holds an instance is followed too', () => {
  class Deep {
    #held = field(this, 'held', new Ext());
    get held() {
      return this.#held.get();
    }
  }
  const deep = new Deep();
  const stop = follow(deep);
  expect(deep.held.starts).toBe(1);
  stop();
  expect(deep.held.stops).toBe(1);
});

test('a derived field is not computed by following the holder, and a failing one does not throw', () => {
  const spy = vi.fn(() => 1);
  class Store {
    #items = field(this, 'items', [] as { name: string }[]);
    get items() {
      return this.#items.get();
    }
    set items(value) {
      this.#items.set(value);
    }
    #first = derivedField(this, 'first', () => this.items[0]!.name);
    get first() {
      return this.#first.get();
    }
    #n = field(this, 'n', 0);
    set n(value: number) {
      this.#n.set(value);
    }
    #report = derivedField(this, 'report', () => spy());
    get report() {
      return this.#report.get();
    }
  }
  const store = new Store();
  let runs = 0;
  const stop = effect(() => {
    proxyVersion(store)!.get();
    runs++;
  });
  store.items = [{ name: 'a' }];
  store.items = [];
  store.n = 1;
  store.n = 2;
  expect(runs).toBe(5);
  expect(spy).not.toHaveBeenCalled();
  stop();
});

test('instances that hold each other, or themselves, still stop when the last follower goes', () => {
  class Node {
    #other = rawField<unknown>(this, 'other', null);
    get other() {
      return this.#other.get() as Node | null;
    }
    set other(value: Node | null) {
      this.#other.set(value);
    }
    #ext = rawField(this, 'ext', new Ext());
    get ext() {
      return this.#ext.get();
    }
  }
  const a = new Node();
  const b = new Node();
  a.other = b;
  b.other = a;
  const self = new Node();
  self.other = self;

  const stopA = follow(a);
  expect([a.ext.starts, b.ext.starts]).toEqual([1, 1]);
  stopA();
  expect([a.ext.stops, b.ext.stops]).toEqual([1, 1]);

  const stopSelf = follow(self);
  expect(self.ext.starts).toBe(1);
  stopSelf();
  expect(self.ext.stops).toBe(1);
});

test('an instance that is held by two followed holders stops with the last of them', () => {
  const shared = new Ext();
  const one = new Holder();
  const two = new Holder();
  one.held = shared;
  two.held = shared;
  const stopOne = follow(one);
  const stopTwo = follow(two);
  expect([shared.starts, shared.stops]).toEqual([1, 0]);
  stopOne();
  expect(shared.stops).toBe(0);
  stopTwo();
  expect(shared.stops).toBe(1);
});

test('a #private field that no component read, and instances inside an array, are not followed through the holder', () => {
  class Hidden {
    #held = rawField(this, '#held', new Ext());
    get ext() {
      return this.#held.peek();
    }
  }
  class Listed {
    #list = rawField(this, 'list', [new Ext()]);
    get ext() {
      return this.#list.peek()[0]!;
    }
  }
  const hidden = new Hidden();
  const listed = new Listed();
  const stopHidden = follow(hidden);
  const stopListed = follow(listed);
  expect([hidden.ext.starts, listed.ext.starts]).toEqual([0, 0]);
  stopHidden();
  stopListed();
});

test('a #private field is followed once a render has read it, by who subscribes after it', () => {
  class Hidden {
    #held = rawField<any>(this, '#held', new Ext());
    get held() {
      return this.#held.get();
    }
    set held(value) {
      this.#held.set(value);
    }
  }
  const hidden = new Hidden();
  const version = proxyVersion(hidden)!;
  const component = { notify() {} };
  version.subscribe(component);
  // An event handler or an effect that reads it is not a render.
  const ext: Ext = hidden.held;
  version.subscribe(component);
  expect(ext.starts).toBe(0);

  setRenderCheck(() => true);
  void hidden.held;
  setRenderCheck(() => false);
  // The render commits nothing by itself.
  expect(ext.starts).toBe(0);
  version.subscribe(component);
  expect([ext.starts, ext.stops]).toEqual([1, 0]);

  const next = new Ext();
  hidden.held = next;
  expect([ext.stops, next.starts]).toEqual([1, 1]);
  version.unsubscribe(component);
  expect([ext.starts, next.starts, next.stops]).toEqual([1, 1, 1]);
});

/** An instance with a `#private` field, and what a component does with one. */
class Private {
  #held: ReturnType<typeof rawField<any>>;
  constructor(held: unknown) {
    this.#held = rawField<any>(this, '#held', held);
  }
  get held() {
    return this.#held.get();
  }
}
function render<T>(read: () => T): T {
  setRenderCheck(() => true);
  try {
    return read();
  } finally {
    setRenderCheck(() => false);
  }
}

test('a render that reads a $derived field again does not look through what it read again', () => {
  const list = proxy(Array.from({ length: 50 }, (_, n) => ({ n })));
  class Totals {
    #held = rawField(this, '#held', new Ext());
    #total = derivedField(this, 'total', () => list.reduce((sum, item) => sum + item.n, 0) + this.#held.get().starts);
    get total() {
      return this.#total.get();
    }
  }
  const totals = new Totals();
  const stop = follow(totals);
  expect(render(() => totals.total)).toBe(1225);
  const keys = vi.spyOn(Map.prototype, 'keys');
  for (let n = 0; n < 20; n++) render(() => totals.total);
  const calls = keys.mock.calls.length;
  keys.mockRestore();
  expect(calls).toBe(0);
  stop();
});

test('a $derived field that reads another #private field without a new value is looked through again', () => {
  class Switch {
    #first = rawField(this, '#first', new Ext());
    #second = rawField(this, '#second', new Ext());
    #on = field(this, 'on', false);
    #inner = derivedField(this, 'inner', () => ((this.#on.get() ? this.#second : this.#first).get(), 'same'));
    #outer = derivedField(this, 'outer', () => this.#inner.get() + '!');
    get outer() {
      return this.#outer.get();
    }
    turn() {
      this.#on.set(true);
    }
    get starts() {
      return [this.#first.peek().starts, this.#second.peek().starts];
    }
  }
  const it = new Switch();
  const version = proxyVersion(it)!;
  const component = { notify() {} };
  version.subscribe(component);
  render(() => it.outer);
  version.subscribe(component);
  expect(it.starts).toEqual([1, 0]);
  it.turn();
  render(() => it.outer);
  version.subscribe(component);
  expect(it.starts).toEqual([1, 1]);
  version.unsubscribe(component);
});

test('a held instance that fails to start harms neither who subscribes then nor the other holders', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  class Broken {
    #s = reactiveInstance(this, () => {
      throw new Error('no start');
    });
  }
  const broken = new Private(new Broken());
  const ext = new Ext();
  const fine = new Private(ext);
  const stops = [follow(broken), follow(fine)];
  render(() => [broken.held, fine.held]);

  const n = signal(0);
  const seen: number[] = [];
  const stop = effect(() => void seen.push(n.get()));
  n.set(1);
  expect(seen).toEqual([0, 1]);
  expect(ext.starts).toBe(1);
  expect(error.mock.calls.map(String)).toEqual([expect.stringContaining('no start')]);
  error.mockRestore();
  stop();
  for (const end of stops) end();
});

test('an instance that a render read is not kept when no commit follows', async () => {
  let ref: WeakRef<object>;
  (() => {
    const one = new Private(new Ext());
    render(() => one.held);
    ref = new WeakRef(one);
  })();
  for (let n = 0; n < 10 && ref!.deref(); n++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    globalThis.gc!();
  }
  expect(ref!.deref()).toBeUndefined();
});
