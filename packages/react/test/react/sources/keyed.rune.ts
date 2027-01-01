import { $state } from '@re-runes/react';
import { keyed, pages, resource } from '@re-runes/react/reactivity';

/** Each request of a test: what was asked for, whether it was aborted, and how to answer it. */
export interface Asked {
  id: string;
  signal: AbortSignal;
  answer(value: string): void;
}
export const asked: Asked[] = [];
export const askedFor = () => asked.map(({ id }) => id);

const ask = (id: string, { signal }: { signal: AbortSignal }) =>
  new Promise<string>((answer) => asked.push({ id, signal, answer }));

/** A family that is fresh for ever, so that only what is new is asked for. */
export const things = keyed((id: string) => resource(() => id, ask, { staleTime: Infinity }));

/** A family for a value of a hook that is an object. */
export const calls = keyed((call: { url: string; page?: number }) =>
  resource(() => call, ({ url, page = 0 }, context) => ask(`${url}?${page}`, context), { staleTime: Infinity }),
);

/** A family of lists. */
export const lists = keyed((id: string) =>
  pages((context: { cursor: number | undefined; signal: AbortSignal }) => ask(`${id}${context.cursor ?? 1}`, context), {
    next: (last: string) => (last.endsWith('.') ? undefined : Number(last.at(-1)) + 1),
    staleTime: Infinity,
  }),
);

/** A family of lists that keeps none that is closed: each opening starts at the first page. */
export const openings = keyed(
  (id: string) =>
    pages((context: { cursor: number | undefined; signal: AbortSignal }) => ask(`${id}${context.cursor ?? 1}`, context), {
      next: (last: string) => Number(last.at(-1)) + 1,
      staleTime: Infinity,
      refetchOnReconnect: true,
    }),
  { max: 0 },
);

export const shown = $state({ on: true });
