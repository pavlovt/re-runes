// Instances of classes with rune fields. The classes are written here as the
// transform writes them.
import { afterEach, describe, expect, test } from 'vitest';
import { computed, effect } from '../src/graph';
import { update } from '../src/helpers';
import {
  derivedField,
  field,
  frozenSnapshot,
  proxy,
  proxyVersion,
  rawField,
  setRenderCheck,
  snapshot,
  state,
} from '../src/proxy';

class Todo {
  #done = field(this, 'done', false);
  get done() {
    return this.#done.get();
  }
  set done(value) {
    this.#done.set(value);
  }
  #tags = field(this, 'tags', [] as string[]);
  get tags() {
    return this.#tags.get();
  }
  #toggles = field(this, '#toggles', 0);
  get toggles() {
    return this.#toggles.get();
  }
  #label = derivedField(this, 'label', () => `${this.text}${this.done ? '+' : '-'}`);
  get label() {
    return this.#label.get();
  }
  #text;
  get text() {
    return this.#text.get();
  }
  set text(value) {
    this.#text.set(value);
  }
  note = 'plain';
  constructor(text: string) {
    this.#text = field(this, 'text', text);
  }
  toggle() {
    this.done = !this.done;
    update(this.#toggles, 1);
  }
}

class Urgent extends Todo {
  #level = field(this, 'level', 1);
  get level() {
    return this.#level.get();
  }
  set level(value) {
    this.#level.set(value);
  }
}

class Box {
  #big = rawField(this, 'big', { list: [1] });
  get big() {
    return this.#big.get();
  }
  set big(value) {
    this.#big.set(value);
  }
}

class Money {
  #cents = field(this, 'cents', 150);
  get cents() {
    return this.#cents.get();
  }
  toJSON() {
    return { euros: this.cents / 100 };
  }
}

afterEach(() => setRenderCheck(() => false));

/** Runs `read` in an effect and returns what each run saw. */
function watch<T>(read: () => T) {
  const seen: T[] = [];
  effect(() => void seen.push(read()));
  return seen;
}

const versionOf = (value: unknown) => proxyVersion(value)!.peek();

describe('fields', () => {
  test('a write re-runs what read the field, through derived fields too', () => {
    const todo = new Todo('a');
    const done = watch(() => todo.done);
    const label = watch(() => todo.label);
    todo.toggle();
    expect(done).toEqual([false, true]);
    expect(label).toEqual(['a-', 'a+']);
    expect(todo.toggles).toBe(1);
  });

  test('a $state field is deep, a $state.raw field is not', () => {
    const todo = new Todo('a');
    const tags = watch(() => todo.tags.join());
    todo.tags.push('x');
    expect(tags).toEqual(['', 'x']);

    const box = new Box();
    const list = watch(() => box.big.list.length);
    box.big.list.push(2);
    expect(list).toEqual([1]);
    box.big = { list: [] };
    expect(list).toEqual([1, 0]);
  });

  test('an instance is not copied into state, and a change to it reaches its holders', () => {
    const todo = new Todo('a');
    const list = proxy([todo]);
    const holder = state(proxy({ list }));
    expect(list[0]).toBe(todo);
    const before = versionOf(holder.peek());
    todo.done = true;
    expect(versionOf(holder.peek())).toBeGreaterThan(before);

    list.pop();
    const after = versionOf(holder.peek());
    todo.done = false;
    expect(versionOf(holder.peek())).toBe(after);
  });

  test('a subclass shares one version with its parent class', () => {
    const urgent = new Urgent('u');
    const first = frozenSnapshot(urgent);
    urgent.level = 2;
    const second = frozenSnapshot(urgent);
    urgent.done = true;
    expect(second).not.toBe(first);
    expect(frozenSnapshot(urgent)).not.toBe(second);
    expect(snapshot(urgent)).toMatchObject({ done: true, level: 2, text: 'u' });
  });
});

describe('what render sees', () => {
  test('one view per version', () => {
    const todo = new Todo('a');
    const view = frozenSnapshot(todo);
    expect(view).not.toBe(todo);
    expect(frozenSnapshot(todo)).toBe(view);
    expect(view).toBeInstanceOf(Todo);
    expect(view.constructor).toBe(Todo);
    todo.done = true;
    expect(frozenSnapshot(todo)).not.toBe(view);
  });

  test('a change inside a field gives a new view', () => {
    const todo = new Todo('a');
    const view = frozenSnapshot(todo);
    todo.tags.push('x');
    expect(frozenSnapshot(todo)).not.toBe(view);
  });

  test('a list holds views, and only the changed one is replaced', () => {
    const list = proxy([new Todo('a'), new Todo('b')]);
    const before = frozenSnapshot(list);
    list[0]!.done = true;
    const after = frozenSnapshot(list);
    expect(after[0]).not.toBe(before[0]);
    expect(after[1]).toBe(before[1]);
  });

  test('reads in render are frozen', () => {
    const todo = new Todo('a');
    const view = frozenSnapshot(todo);
    setRenderCheck(() => true);
    expect(() => view.tags.push('x')).toThrow(/read-only snapshot/);
    expect(view.label).toBe('a-');
  });

  test('methods and writes of a view reach the instance', () => {
    const todo = new Todo('a');
    const view = frozenSnapshot(todo);
    view.toggle();
    expect(todo.done).toBe(true);
    expect(todo.toggles).toBe(1);
    view.done = false;
    expect(todo.done).toBe(false);
    view.tags.push('x');
    expect(todo.tags).toEqual(['x']);
  });

  test('state keeps the instance, not a view of it', () => {
    const todo = new Todo('a');
    const view = frozenSnapshot(todo);
    const list = proxy([] as Todo[]);
    list.push(view);
    expect(list[0]).toBe(todo);
    expect(proxy([view])[0]).toBe(todo);
    expect(state(view).get()).toBe(todo);
  });
});

describe('$state.snapshot', () => {
  test('is a plain object of the public rune fields and the own fields', () => {
    const todo = new Todo('a');
    todo.tags.push('x');
    const out = snapshot([todo])[0];
    expect(out).toEqual({ done: false, tags: ['x'], label: 'a-', text: 'a', note: 'plain' });
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
  });

  test('uses toJSON if the instance has one', () => {
    expect(snapshot({ price: new Money() })).toEqual({ price: { euros: 1.5 } });
  });

  test('handles cycles through toJSON', () => {
    class SelfRef {
      #n = field(this, 'n', 1);
      get n() {
        return this.#n.get();
      }
      toJSON() {
        return { n: this.n, self: this };
      }
    }
    const selfRef = snapshot(new SelfRef()) as unknown as { n: number; self: unknown };
    expect(selfRef.n).toBe(1);
    expect(selfRef.self).toBe(selfRef);

    class SelfReturn {
      #n = field(this, 'n', 2);
      get n() {
        return this.#n.get();
      }
      toJSON() {
        return this;
      }
    }
    expect(snapshot(new SelfReturn())).toEqual({ n: 2 });

    class Node {
      #name = field(this, 'name', '');
      other?: Node;
      constructor(name: string) {
        this.#name.set(name);
      }
      get name() {
        return this.#name.get();
      }
      toJSON() {
        return { name: this.name, other: this.other };
      }
    }
    const a = new Node('a');
    const b = new Node('b');
    a.other = b;
    b.other = a;
    const nodeSnap = snapshot(a) as { name: string; other: { name: string; other: unknown } };
    expect(nodeSnap.name).toBe('a');
    expect(nodeSnap.other.name).toBe('b');
    expect(nodeSnap.other.other).toBe(nodeSnap);
  });

  test('is tracked on class instances', () => {
    const todo = new Todo('a');
    const seen: boolean[] = [];
    const stop = effect(() => void seen.push(snapshot(todo).done));
    todo.done = true;
    expect(seen).toEqual([false, true]);
    stop();

    class Boxed {
      #n = field(this, 'n', 1);
      get n() {
        return this.#n.get();
      }
      set n(v) {
        this.#n.set(v);
      }
      toJSON() {
        return { doubled: this.n * 2 };
      }
    }
    const boxed = new Boxed();
    const doubled: number[] = [];
    const stopBoxed = effect(() => void doubled.push((snapshot(boxed) as unknown as { doubled: number }).doubled));
    boxed.n = 3;
    expect(doubled).toEqual([2, 6]);
    stopBoxed();
  });
});

test('creating state while rendering is refused', () => {
  setRenderCheck(() => true);
  expect(() => new Todo('a')).toThrow('Use useFactory(() => new Todo())');
});

test('a computed may use instances', () => {
  const list = proxy([new Todo('a')]);
  const open = computed(() => list.filter((todo) => !todo.done).length);
  expect(open.get()).toBe(1);
  list[0]!.done = true;
  expect(open.get()).toBe(0);
});
