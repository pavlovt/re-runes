import { $derived, $state } from '@re-runes/react';
import { resource } from '@re-runes/react/reactivity';

/** The names of the resources that were fetched, in order. */
export const asked: string[] = [];
const ask = (name: string) =>
  resource(
    () => {
      asked.push(name);
      return Promise.resolve(`${name}!`);
    },
    { name, staleTime: Infinity },
  );

class Inner {
  open = $state.raw(ask('inner'));
}

/** Resources that are read through a getter or a method only. */
export class Hidden {
  #list = $state.raw(ask('list'));
  #late = $state.raw(ask('late'));
  #unread = $state.raw(ask('unread'));
  #inner = $state.raw(new Inner());
  n = $state(0);

  get list() {
    return this.#list;
  }
  late() {
    return this.#late.current ?? 'loading';
  }
  get inner() {
    return this.#inner;
  }
  refresh() {
    return this.#unread.invalidate();
  }
}

export const hidden = new Hidden();
export const createHidden = () => new Hidden();

/** A resource in a plain private field, which nothing links to the instance. */
export class Unlinked {
  #list = ask('unlinked');
  n = $state(0);
  get list() {
    return this.#list;
  }
}
export const unlinked = new Unlinked();

/** An instance in a plain object is followed through the object. */
export function createParts() {
  let n = $state(0);
  return {
    get n() {
      return n;
    },
    part: new Hidden(),
    list: ask('part'),
  };
}

/** A resource that only a `$derived` field reads. */
export class Counted {
  #list = $state.raw(ask('counted'));
  #other = $state.raw(ask('uncounted'));
  length = $derived.by(() => this.#list.current?.length ?? -1);
  double = $derived(this.length * 2);
  n = $state(0);
  otherLength() {
    return this.#other.current?.length;
  }
}
export const createCounted = () => new Counted();

/** Instances in a plain object: a component follows them through it. */
export const stores = { first: new Hidden(), second: new Hidden() };
export const createStores = () => ({ first: new Hidden(), second: new Hidden() });
export const createAsk = () => ask('prop');
