import { $state, $derived } from '@re-runes/vue';

export class Draft {
  n = $state(1);
  shown = $derived(this.n * 2);
  confirm(value: number) {
    this.shown = value;
  }
}
