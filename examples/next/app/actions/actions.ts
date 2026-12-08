'use server';

import { saved } from '@/stores/server.rune';

// A Server Action is not rendering, so it can change module state.
export async function save(item: string) {
  saved.items.push(item);
}

export async function echo(value: unknown) {
  return JSON.stringify(value);
}
