import { $effect, $state } from '@re-runes/react';
import { resource } from '@re-runes/react/reactivity';

export const log: string[] = [];
export const view = $state({ page: 1 });

export class Box {
  count = $state(0);
  add() {
    this.count++;
  }
  constructor(readonly name: string) {
    log.push(`make ${name}`);
    $effect(() => {
      log.push(`start ${name} ${this.count}`);
      return () => log.push(`stop ${name}`);
    });
  }
}

export interface Asked {
  url: string;
  signal: AbortSignal;
  answer(value: string): void;
}
export const asked: Asked[] = [];
export const load = (url: string) =>
  resource(
    () => url,
    (url, { signal }) => new Promise<string>((answer) => asked.push({ url, signal, answer })),
  );
