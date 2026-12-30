import { update as $$update, state as $$state, field as $$field, derivedField as $$derivedField, moduleStart as $$moduleStart, moduleEnd as $$moduleEnd } from "@re-runes/react/internal";
$$moduleStart();
export class Cart {
  #items = $$field<string[]>(this, "items", []);
  get items() {
    return this.#items.get();
  }
  set items(value) {
    this.#items.set(value);
  }
  #size = $$derivedField(this, "size", () => this.items.length);
  get size() {
    return this.#size.get();
  }
  set size(value) {
    this.#size.set(value);
  }
  add(name: string) {
    this.items.push(name);
  }
}
export const cart = new Cart();
const opened = $$state(0);
export const visits = {
  get opened() {
    return opened.get();
  },
  open: () => $$update(opened, 1)
};
$$moduleEnd();