// `$inspect`: logs values, and logs them again when anything in them changes. A
// debugging aid, so it does nothing in production or on the server.

import { effect as run, untrack, type EffectFn } from './graph';
import { SERVER } from './guard';
import { effect, hasOwner } from './owner';
import { isPlain, proxyVersion, snapshot } from './proxy';

// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

export type Inspector = (type: 'init' | 'update', ...values: unknown[]) => void;

/** Makes the running effect depend on everything in `value`. */
function watch(value: unknown, seen: Set<unknown>): void {
  if (typeof value !== 'object' || value === null || seen.has(value)) return;
  seen.add(value);
  // State, a class instance too, has one version for every change below it.
  const version = proxyVersion(value);
  if (version) version.get();
  else if (isPlain(value)) for (const item of Object.values(value)) watch(item, seen);
}

/** The function of the effect behind an `$inspect`. */
export function inspection(
  read: () => unknown[],
  inspector: Inspector = (type, ...values) => console.log(type, ...values),
  kept = { logged: false },
): EffectFn {
  return () => {
    const values = read();
    const seen = new Set<unknown>();
    for (const value of values) watch(value, seen);
    const copies = values.map((value) => snapshot(value));
    const type = kept.logged ? 'update' : 'init';
    kept.logged = true;
    untrack(() => inspector(type, ...copies));
  };
}

/** `$inspect` outside a component's own body. */
export function inspect(read: () => unknown[], inspector?: Inspector): void {
  if (!DEV || SERVER) return;
  const fn = inspection(read, inspector);
  // An owner stops it. With none, it logs for as long as the state lives.
  if (hasOwner()) effect(fn);
  else run(fn);
}
