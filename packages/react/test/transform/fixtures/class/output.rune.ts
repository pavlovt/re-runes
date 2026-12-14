import { update as $$update, updatePre as $$updatePre, state as $$state, field as $$field, rawField as $$rawField, derivedField as $$derivedField, effect as $$effect, moduleStart as $$moduleStart, moduleEnd as $$moduleEnd } from "@re-runes/react/internal";
$$moduleStart();
const created = $$state(0);
export class Todo {
  #done_ = $$field(this, "done", false);
  get done() {
    return this.#done_.get();
  }
  set done(value) {
    this.#done_.set(value);
  }
  #tags = $$field<string[]>(this, "tags", []);
  get tags() {
    return this.#tags.get();
  }
  set tags(value) {
    this.#tags.set(value);
  }
  #raw = $$rawField(this, "raw", {
    big: true
  });
  get raw() {
    return this.#raw.get();
  }
  set raw(value) {
    this.#raw.set(value);
  }
  #empty = $$field(this, "empty", undefined);
  get empty() {
    return this.#empty.get();
  }
  set empty(value) {
    this.#empty.set(value);
  }
  #label = $$derivedField(this, "label", () => `${this.text}${this.done ? '+' : '-'}`);
  get label() {
    return this.#label.get();
  }
  set label(value) {
    this.#label.set(value);
  }
  #count = $$derivedField(this, "count", () => this.tags.length);
  get count() {
    return this.#count.get();
  }
  set count(value) {
    this.#count.set(value);
  }
  // The private name that `done` would take is in use.
  #done = 1;
  #toggles = $$field(this, "#toggles", 0);
  #doubled = $$derivedField(this, "#doubled", () => this.#toggles.get() * 2);
  #text;
  get text() {
    return this.#text.get();
  }
  set text(value) {
    this.#text.set(value);
  }
  constructor(text: string) {
    this.#text = $$field(this, "text", text);
    $$update(created, 1);
  }
  toggle(other?: Todo) {
    this.done = !this.done;
    $$update(this.#toggles, 1);
    $$updatePre(this.#toggles, 1);
    const before = $$update(this.#toggles, 1);
    this.#toggles.set(this.#toggles.get() + before);
    this.#toggles.set(this.#toggles.get() + this.#doubled.get());
    this.#toggles.get() || this.#toggles.set(1);
    $$update(other!.#toggles, -1);
    return [other?.#toggles.get(), this.#doubled.get(), #toggles in this, this.#done];
  }
}
export class Urgent extends Todo {
  #secret: string;
  #level;
  get level() {
    return this.#level.get();
  }
  set level(value) {
    this.#level.set(value);
  }
  constructor() {
    super('urgent');
    this.#level = $$field(this, "level", 1);
    this.#secret = $$field(this, "#secret", 's');
    this.#secret.set(this.#secret.get() + '!');
    $$effect(() => console.log(this.level, this.#secret.get()));
  }
}
export const Counter = class {
  #value = $$field(this, "value", created.get());
  get value() {
    return this.#value.get();
  }
  set value(value) {
    this.#value.set(value);
  }
};
$$moduleEnd();
