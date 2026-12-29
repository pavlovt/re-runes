import { $effect, $state } from '@re-runes/react';
import { resource } from '@re-runes/react/reactivity';

export const asked: string[] = [];

/** As in docs/resource.md, "Waiting until the user stops typing". */
export class SearchBox {
  text = $state('');
  #asked = $state('');

  readonly results = $state.raw(
    resource(
      () => this.#asked || undefined,
      async (text) => {
        asked.push(text);
        return [text];
      },
      { keepPrevious: true, staleTime: 10_000 },
    ),
  );

  constructor() {
    $effect(() => {
      const next = this.text.trim();
      const timer = setTimeout(() => (this.#asked = next), next ? 300 : 0);
      return () => clearTimeout(timer);
    });
  }

  type(text: string) {
    this.text = text;
  }

  get pending() {
    return this.text.trim() !== this.#asked || this.results.loading;
  }
}
