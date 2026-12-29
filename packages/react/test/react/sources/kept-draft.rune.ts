import { $state } from '@re-runes/react';
import { resource } from '@re-runes/react/reactivity';

export class Search {
  text = $state('');
  hits = $state(0);
  tags = $state(['a']);

  constructor(text = '') {
    this.text = text;
  }
  label() {
    return `text ${this.text}`;
  }
  hit() {
    this.hits++;
  }
  retext(text: string) {
    this.text = text;
  }
}
export const createSearch = () => new Search('a');

export class Shop {
  search = $state.raw(new Search('a'));
}
export const shop = new Shop();

export interface Item {
  id: number;
  name: string;
  done: boolean;
  address: { city: string };
}
const item = (id: number, name: string): Item => ({ id, name, done: false, address: { city: 'Sofia' } });
export const list = $state({ items: [item(1, 'pen'), item(2, 'pen')], picked: 0 });
export function resetList() {
  list.items = [item(1, 'pen'), item(2, 'pen')];
  list.picked = 0;
}

export const renamePicked = (name: string) => void (list.items[list.picked]!.name = name);

/** Reads the name and the city only. */
export const describe = (item: Item) => `${item.name} in ${item.address.city}`;
/** Its result says less than what it read. */
export const size = (item: Item) => item.name.length;

/** An object with getters, and a `$state` object, as a factory makes them. */
export function createForm() {
  let name = $state('a');
  let other = $state(0);
  return {
    get name() {
      return name;
    },
    get other() {
      return other;
    },
    rename: (next: string) => void (name = next),
    touch: () => void other++,
  };
}
export function createObject() {
  const object = $state({ name: 'a', other: 0 });
  return object;
}

export function createRows() {
  const a = $state({ name: 'a', count: 0 });
  const b = $state({ name: 'b', count: 0 });
  return [a, b];
}
type Rows = ReturnType<typeof createRows>;
export const touchRow = (rows: Rows) => void rows[0]!.count++;
export const renameRow = (rows: Rows, name: string) => void (rows[0]!.name = name);

type Obj = ReturnType<typeof createObject>;
export const touchObject = (object: Obj) => void object.other++;
export const renameObject = (object: Obj, name: string) => void (object.name = name);

export const answers: ((title: string) => void)[] = [];
export const title = resource(() => new Promise<{ title: string }>((resolve) => answers.push((title) => resolve({ title }))));
