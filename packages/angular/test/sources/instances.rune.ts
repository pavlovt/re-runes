import { $effect, $state } from '@re-runes/angular';
import { resource } from '@re-runes/angular/reactivity';

/** Holds a resource behind a getter only. */
export class Hidden {
  #data = $state.raw(resource(() => Promise.resolve('answer'), { name: 'hidden' }));
  hits = $state(0);
  text = $state('');

  get data() {
    return this.#data;
  }

  /** Reads no state. */
  open(log: string[]) {
    log.push('open');
    this.hits = log.length;
    return () => void log.push('close');
  }

  label() {
    return `text ${this.text}`;
  }
}

/** Effects that use an instance made elsewhere. */
export function use(hidden: Hidden, log: string[]) {
  $effect(() => hidden.open(log));
  $effect(() => void log.push(hidden.label()));
}
