import { $state } from '@re-runes/react';
import { keyed, resource } from '@re-runes/react/reactivity';

export const perms = $state<Record<string, string>>({ a: 'a0', b: 'b0', x: 'x0' });
export const reset = () => Object.assign(perms, { a: 'a0', b: 'b0', x: 'x0' });
export const can = (key: string) => perms[key]!;
export const api = { known: (key: string) => perms[key]! };

export const family = keyed((id: string) => resource(async () => `data of ${id}`, { staleTime: Infinity }));
export const lib = { famOf: () => family };

export class Doc {
  payload = $state.raw<{ bytes: Uint8Array } | null>(null);
  constructor(payload: { bytes: Uint8Array }) {
    this.payload = payload;
  }
}
export const docSize = (doc: Doc) => doc.payload!.bytes.length;
