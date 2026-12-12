// `$inspect`: logs values, and logs them again when anything in them changes. A
// debugging aid, so it does nothing in production or on the server.

import { Computed, currentObserver, effect as run, Source, untrack, type EffectFn } from './graph';
import { SERVER } from './guard';
import { effect, hasOwner } from './owner';
import { describeSource, isPlain, proxyVersion, snapshot } from './proxy';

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

/** For each traced effect or derived: what its last run read, with the versions. */
const lastRun = new WeakMap<object, Map<Source<unknown>, number>>();

/**
 * `$inspect.trace(label)`, the first statement of an effect's or a derived's
 * function: logs why it runs, with the name and value of what changed.
 */
export function trace(label: string): void {
  if (!DEV || SERVER) return;
  const observer = currentObserver() as { deps: Map<Source<unknown>, number> } | null;
  if (!observer) return;
  const previous = lastRun.get(observer);
  // The map this run fills, which the next run compares with.
  lastRun.set(observer, observer.deps);
  untrack(() => {
    if (!previous) {
      console.log(`${label}: first run`);
      return;
    }
    const changed = [...previous].filter(([source, version]) => {
      source.refresh();
      return source.version !== version;
    });
    const what = changed.length === 1 ? 'this' : `these ${changed.length}`;
    console.groupCollapsed(`${label}: ran again, because ${what} changed`);
    for (const [source] of changed) {
      const described = describeSource(source);
      if (described) console.log(...described);
      else console.log(source instanceof Computed ? '$derived' : '$state', snapshot(source.peek()));
    }
    console.groupEnd();
  });
}
