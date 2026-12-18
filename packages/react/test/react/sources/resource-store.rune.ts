import { $state } from '@re-runes/react';
import { resource } from '@re-runes/react/reactivity';

export const requests: { id: number; signal: AbortSignal; answer: (text: string) => void }[] = [];

export const filter = $state({ id: 1 });

/** A request that the test answers by hand. */
export const item = resource(
  () => filter.id,
  (id, { signal }) =>
    new Promise<string>((resolve) => {
      requests.push({ id, signal, answer: (text) => resolve(text) });
    }),
);
