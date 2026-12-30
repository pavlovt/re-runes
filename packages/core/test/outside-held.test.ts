// @vitest-environment jsdom
// A plain object with getters in a rune field of an instance, followed once a render has read the field.
import { afterEach, expect, test } from 'vitest';
import { signal } from '../src/graph';
import { proxyVersion, rawField, setRenderCheck } from '../src/proxy';
import { createSubscriber } from '../src/subscriber';

afterEach(() => setRenderCheck(() => false));

type Value = { readonly n: number };

class Holder {
  #work;
  constructor(value: Value) {
    this.#work = rawField(this, 'work', value);
  }
  get work() {
    return this.#work.get();
  }
  set work(value: Value) {
    this.#work.set(value);
  }
}

function inRender<T>(read: () => T): T {
  setRenderCheck(() => true);
  try {
    return read();
  } finally {
    setRenderCheck(() => false);
  }
}

function own(stop: () => void = () => {}) {
  const log = { starts: 0, stops: 0, update: () => {} };
  const subscribe = createSubscriber((update) => {
    log.starts++;
    log.update = update;
    return () => {
      log.stops++;
      stop();
    };
  });
  const value = {
    get n() {
      subscribe();
      return 1;
    },
  };
  return { value, log };
}

test('a render alone starts nothing; following the instance does, and stops it', () => {
  const { value, log } = own();
  const holder = new Holder(value);
  const version = proxyVersion(holder)!;
  const reader = { heard: 0, notify: () => void reader.heard++ };
  version.subscribe(reader);
  expect(log.starts).toBe(0);
  version.unsubscribe(reader);

  inRender(() => holder.work.n);
  expect(log.starts).toBe(0);
  version.subscribe(reader);
  expect(log.starts).toBe(1);
  log.update();
  expect(reader.heard).toBe(1);
  version.unsubscribe(reader);
  expect(log.stops).toBe(1);
});

test('a change while nobody follows the instance gives it a new version when it is asked for', () => {
  const n = signal(1);
  const holder = new Holder({
    get n() {
      return n.get();
    },
  });
  inRender(() => holder.work.n);
  const version = proxyVersion(holder)!;
  version.refresh();
  const before = version.version;
  version.refresh();
  expect(version.version).toBe(before);
  n.set(2);
  version.refresh();
  expect(version.version).toBeGreaterThan(before);
});

test('a stop that throws does not keep the others from stopping', () => {
  const bad = own(() => {
    throw new Error('stop');
  });
  const good = own();
  class Two {
    #a = rawField(this, '#a', bad.value);
    #b = rawField(this, '#b', good.value);
    get n() {
      return this.#a.get().n + this.#b.get().n;
    }
  }
  const two = new Two();
  inRender(() => two.n);
  const version = proxyVersion(two)!;
  const reader = { notify() {} };
  version.subscribe(reader);
  expect(() => version.unsubscribe(reader)).toThrow('stop');
  expect([bad.log.stops, good.log.stops]).toEqual([1, 1]);
});

test('an instance that is dropped, and a value that was replaced, are collected', async () => {
  // Outlives them: what their getters read.
  const n = signal(1);
  const make = () => ({
    get n() {
      return n.get();
    },
  });
  const kept = new Holder(make());
  // Made here: a function made below would keep what is below.
  const reader = { notify() {} };
  const refs = (() => {
    const dropped = new Holder(make());
    inRender(() => dropped.work.n + kept.work.n);
    for (const holder of [dropped, kept]) proxyVersion(holder)!.subscribe(reader);
    const refs = [new WeakRef<object>(dropped), new WeakRef<object>(kept.work)];
    proxyVersion(dropped)!.unsubscribe(reader);
    kept.work = make();
    return refs;
  })();
  for (let i = 0; i < 3; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    globalThis.gc!();
  }
  expect(refs.map((ref) => ref.deref())).toEqual([undefined, undefined]);
  expect(kept.work.n).toBe(1);
});
