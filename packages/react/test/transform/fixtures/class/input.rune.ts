import { $derived, $effect, $state } from '@re-runes/react';

let created = $state(0);

export class Todo {
  done = $state(false);
  tags: string[] = $state<string[]>([]);
  raw = $state.raw({ big: true });
  empty? = $state();
  private readonly label = $derived(`${this.text}${this.done ? '+' : '-'}`);
  count = $derived.by(() => this.tags.length);
  declare text: string;
  // The private name that `done` would take is in use.
  #done = 1;
  #toggles = $state(0);
  #doubled = $derived(this.#toggles * 2);

  constructor(text: string) {
    this.text = $state(text);
    created++;
  }

  toggle(other?: Todo) {
    this.done = !this.done;
    this.#toggles++;
    ++this.#toggles;
    const before = this.#toggles++;
    this.#toggles = this.#toggles + before;
    this.#toggles += this.#doubled;
    this.#toggles ||= 1;
    other!.#toggles--;
    return [other?.#toggles, this.#doubled, #toggles in this, this.#done];
  }
}

export class Urgent extends Todo {
  level!: number;
  #secret: string;
  constructor() {
    super('urgent');
    this.level = $state(1);
    this.#secret = $state('s');
    this.#secret += '!';
    $effect(() => console.log(this.level, this.#secret));
  }
}

export const Counter = class {
  value = $state(created);
};
