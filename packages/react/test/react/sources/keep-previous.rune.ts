import { $state } from '@re-runes/react';
import { keyed, pages, resource } from '@re-runes/react/reactivity';

export interface Asked {
  id: string;
  answer(value: string[]): void;
  fail(error: Error): void;
}
export const asked: Asked[] = [];
export const view = $state({ id: 'a' as string | undefined });

const ask = (id: string) => new Promise<string[]>((answer, fail) => asked.push({ id, answer, fail }));
export const lists = keyed((id: string) => resource(() => id, ask, { staleTime: Infinity }));
export const filled = keyed((id: string) => resource(() => id, ask, { initial: [] as string[] }));

/** A list that grows. */
export const feeds = keyed((id: string) =>
  pages((context: { cursor: number | undefined }) => ask(`${id}${context.cursor ?? 1}`), {
    next: (last: string[]) => Number(last[0]!.at(-1)) + 1,
    staleTime: Infinity,
  }),
);

/** Numbers, where an answer may be the same as `initial`. */
export const counts = keyed((id: string) => resource(() => id, async (id) => Number((await ask(id))[0]), { initial: 0 }));

/** A family that keeps one member that nothing reads. */
export const few = keyed((id: string) => resource(() => id, ask, { staleTime: Infinity }), { max: 1 });
