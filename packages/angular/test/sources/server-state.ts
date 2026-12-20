// What the server tests share: start-up state, made when this module is first imported, before
// any request, and what the components saw.
import { proxy } from '@re-runes/core';

export const startup = proxy({ n: 0 });
export const log: string[] = [];

/** Runs a write, and says in the log whether the guard refused it. */
export function attempt(label: string, write: () => void): void {
  try {
    write();
    log.push(`${label}: allowed`);
  } catch (error) {
    log.push(`${label}: ${/while rendering on the server/.test((error as Error).message) ? 'refused' : `failed ${(error as Error).message}`}`);
  }
}
