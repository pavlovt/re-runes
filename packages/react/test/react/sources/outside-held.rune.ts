// Values that `createSubscriber` follows, held in the fields of a class.
import { $derived, $effect, $state } from '@re-runes/react';
import { createSubscriber } from '@re-runes/react/reactivity';

/** A value from outside, read through a getter, as `query` and `action` of torioki give theirs. */
export function own(name = 'own') {
  let n = 0;
  const updates = new Set<() => void>();
  const log = { starts: 0, stops: 0 };
  const subscribe = createSubscriber((update) => {
    log.starts++;
    updates.add(update);
    return () => {
      log.stops++;
      updates.delete(update);
    };
  });
  const value = {
    get n() {
      subscribe();
      return n;
    },
    name,
  };
  return {
    value,
    log,
    /** How many listen now. */
    listening: () => updates.size,
    write(next: number) {
      n = next;
      for (const update of [...updates]) update();
    },
  };
}
export type Own = ReturnType<typeof own>;

export class Field {
  work;
  other = $state(0);
  constructor(from: Own) {
    this.work = $state.raw(from.value);
  }
  replace(by: Own) {
    this.work = by.value;
  }
  add() {
    this.other++;
  }
}

export class Derived {
  #work;
  n = $derived.by(() => this.#work.n);
  constructor(from: Own) {
    this.#work = $state.raw(from.value);
  }
}

export class Getter {
  #work;
  constructor(from: Own) {
    this.#work = $state.raw(from.value);
  }
  get n() {
    return this.#work.n;
  }
}

export class Method {
  #work;
  constructor(from: Own) {
    this.#work = $state.raw(from.value);
  }
  n() {
    return this.#work.n;
  }
}

/** What was the way around it: an effect of the class that reads the value. */
export class WithEffect {
  work;
  constructor(from: Own) {
    this.work = $state.raw(from.value);
    $effect(() => void this.work.n);
  }
}

/** Holds an instance that holds the value. */
export class Outer {
  inner;
  constructor(from: Own) {
    this.inner = $state.raw(new Field(from));
  }
}

/** Two of them: only the one that is read is started. */
export class Two {
  a;
  b;
  constructor(a: Own, b: Own) {
    this.a = $state.raw(a.value);
    this.b = $state.raw(b.value);
  }
}

/** The value one object deeper. */
export class Deeper {
  api;
  constructor(from: Own) {
    this.api = $state.raw({ work: from.value });
  }
}

/** A plain object with getters over state of its own. */
export function createCount() {
  let n = $state(0);
  return {
    get n() {
      return n;
    },
    add: () => void n++,
  };
}
export class HoldsCount {
  count = $state.raw(createCount());
}

export const shared = own('shared');
export const store = new Field(shared);
export const sharedGetter = own('shared getter');
export const getterStore = new Getter(sharedGetter);

/** A page of an app: a list derived from the value and a method over it, and the same over state of the class. */
export class Page {
  work;
  step = $state(0);
  columns = $derived.by(() => ['a', 'b'].map((name) => ({ name, n: this.work.n })));
  steps = $derived.by(() => ['a', 'b'].map((name) => ({ name, n: this.step })));
  constructor(from: Own) {
    this.work = $state.raw(from.value);
  }
  count() {
    return this.work.n;
  }
  stepCount() {
    return this.step;
  }
  add() {
    this.step++;
  }
}

/** With an effect of the class that reads the value too, as an app had to have before. */
export class PageWithEffect extends Page {
  constructor(from: Own) {
    super(from);
    $effect(() => void this.work.n);
  }
}
