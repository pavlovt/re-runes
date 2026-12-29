import { $derived, $state } from '@re-runes/angular';
import { ReactiveMap, resource } from '@re-runes/angular/reactivity';

interface Item {
  id: number;
  name: string;
  done: boolean;
  address: { city: string };
}
const item = (id: number, name: string): Item => ({ id, name, done: false, address: { city: 'Sofia' } });

export class Search {
  text = $state('a');
  hits = $state(0);
  label() {
    return `text ${this.text}`;
  }
}

const describe = (item: Item) => `${item.name} in ${item.address.city}`;
export const answers: ((title: string) => void)[] = [];

/** Drafts that are typed over, each with what it shows until then. */
export class Form {
  search = $state.raw(new Search());
  items = $state([item(1, 'pen'), item(2, 'pen')]);
  picked = $state(0);
  notes = new ReactiveMap<string, string>([['a', 'x']]);
  title = $state.raw(resource(() => new Promise<string>((resolve) => answers.push(resolve))));

  label = $derived(this.search.label());
  name = $derived(this.items[this.picked]!.name);
  text = $derived(describe(this.items[this.picked]!));
  long = $derived(this.name.length);
  count = $derived(this.items.length);
  note = $derived(this.notes.get('a') ?? 'none');
  answer = $derived(this.title.current ?? '');
  heading = $derived(this.answer);
  held = $derived(new Map([['held', this.items[this.picked]!]]));

  get item() {
    return this.items[this.picked]!;
  }
  type() {
    this.label = this.name = this.text = this.note = this.heading = 'mine';
    this.long = this.count = 99;
  }
  unhold() {
    this.held = new Map();
  }
  get shown() {
    return [this.label, this.name, this.text, this.long, this.count, this.note];
  }
}
export const createForm = () => new Form();
