import { $state } from '@re-runes/react';
import { keyed, resource } from '@re-runes/react/reactivity';

export interface Asked<T> {
  id: string;
  answer(value: T): void;
  fail(error: Error): void;
}
export const asked: Asked<any>[] = [];
export const view = $state({ id: 'a' as string | undefined });

const ask = <T,>(id: string) => new Promise<T>((answer, fail) => asked.push({ id, answer, fail }));
export const lists = keyed((id: string) => resource(() => id, (id) => ask<string[]>(id)));
export const counts = keyed((id: string) => resource(() => id, (id) => ask<number>(id), { initial: 0 }));
export const maybe = keyed((id: string) => resource(() => id, (id) => ask<string | undefined>(id)));
export const filled = keyed((id: string) => resource(() => id, (id) => ask<string[]>(id), { initial: [] as string[] }));
