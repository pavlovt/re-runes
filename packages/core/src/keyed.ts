// `keyed`: a resource for each key, in one family. A component asks for the one of a prop with `of(id)`
// while it renders, which is no hook, and two of them with one key share one resource and its request.

import { markFamily } from './family';
import { untrack } from './graph';
import { asModule } from './guard';
import { type Resource, keyOf } from './resource';
import { onServer } from './server';
import { snapshot } from './snapshot';

// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

/** What `keyed()` gives: the resources of a family, by key. */
export interface Keyed<K, R> {
  /** The resource of a key, made the first time. It is no hook, and may be called while a component renders. */
  of(key: K): R;
  /** The resource of a key if it was made: for a write or an event that should make none. */
  get(key: K): R | undefined;
  /** Every resource that is kept: for a write that reaches them all. */
  values(): R[];
  /** The key of each of them, in the same order. */
  keys(): K[];
  /**
   * Forgets what a key has: its answers go and its request is aborted. A resource that something still reads stays the
   * one of its key and asks anew, as with its `clear()`; any other leaves the family.
   */
  delete(key: K): void;
}

export interface KeyedOptions {
  /**
   * How many resources that nothing uses are kept; the least recently asked for go first. Default `50`.
   * With `0` one goes as soon as its last reader has gone, so that the next one starts anew.
   */
  max?: number;
}

/**
 * For how long, in milliseconds, a member stays after it was asked for, whatever `max` is: a component
 * reads it when React has committed the render, and one list may ask for more than `max`. One that is read later
 * than that comes back (`_taken`).
 */
const GRACE = 1000;

/**
 * Makes `keyed` of a package. Not for apps: in Vue and Angular a member must not belong to the component that
 * asks for it first, so `outside` makes it apart from that, and nothing there says that a reader has gone.
 */
export function keyedWith(outside: <R>(make: () => R) => R, released: boolean) {
  return <K, R extends Resource<any, any, any>>(make: (key: K) => R, options?: KeyedOptions): Keyed<K, R> => {
    /** The least recently asked for first. */
    const members = new Map<string, { key: K; member: R; asked: number }>();
    /**
     * Those that were dropped while somebody may still have them, such as a render that has not committed: each is the
     * one of its key again when it is asked for, or the key would have two, and ask twice.
     */
    const dropped = new Map<string, WeakRef<R>>();
    let sweepAt = 100;
    const given = options?.max ?? 50;
    const max = Number.isNaN(given) ? 50 : Math.max(0, given);
    let warned = false;
    const nameOf = (key: K) => untrack(() => keyOf(key, 'keyed() was asked for a key'));
    // A copy of the key: what the caller does with its own later changes no member.
    const made = (key: K) => untrack(() => outside(() => make(snapshot(key))));
    const leave = (name: string, member: R) => {
      members.delete(name);
      dropped.set(name, new WeakRef(member));
      // Its answers go now, as with `max` they should, not when it is collected: no `values()` reaches it to clear it.
      member._empty();
    };

    const drop = (now: number) => {
      if (members.size <= max) return;
      // What is used, or was asked for just now to be used, counts for nothing.
      const unused = [...members].filter(([, { member, asked }]) => now - asked >= GRACE && !member._held());
      for (const [name, { member }] of unused.slice(0, Math.max(0, unused.length - max))) leave(name, member);
      // Names of what was collected. Only now and then: it looks at each.
      if (dropped.size > sweepAt) {
        for (const [name, ref] of dropped) if (!ref.deref()) dropped.delete(name);
        sweepAt = dropped.size * 2 + 100;
      }
      if (DEV && !released && !warned && [...members.values()].filter(({ member }) => member._held(true)).length > max) {
        warned = true;
        console.warn(
          `re-runes: a family of keyed() has more than ${max} resources that were read. Nothing says here when ` +
            'the last reader of one has gone, so they are all kept, and follow their sources. Make the resource in ' +
            'the component, from its props, or raise `max` if there are that many keys.',
        );
      }
    };

    return markFamily({
      of(key: K) {
        const name = nameOf(key);
        // A family of a module would show the answers of one visitor to the next.
        if (onServer()) return made(key);
        const known = members.get(name);
        // What the caller does with its own later changes no key.
        const own = known ? known.key : untrack(() => snapshot(key));
        const now = Date.now();
        const back = known ? undefined : dropped.get(name)?.deref();
        const member = known?.member ?? back ?? asModule(() => made(key));
        dropped.delete(name);
        // Dropped before the component that asked for it had committed: it is the one of its key again, or the next
        // render would make another, which asks a second time. Not if another was made meanwhile.
        if (!known && !back) {
          let read = false;
          member._taken = () => {
            read = true;
            // For `max: 0`: once its reader has gone too, the next one starts anew.
            dropped.delete(name);
            if (!members.has(name)) members.set(name, { key: own, member, asked: Date.now() });
          };
          // Nothing is kept for later: it goes with its last reader, and a render that has it still takes it back.
          if (max === 0) {
            member._left = () => {
              const kept = members.get(name);
              if (kept?.member !== member) return;
              if (read) members.delete(name);
              // Loaded ahead: the component that it is for renders now.
              else kept.asked = Date.now();
            };
          }
        }
        members.delete(name);
        members.set(name, { key: own, member, asked: now });
        if (!known) drop(now);
        return member;
      },
      get: (key: K) => members.get(nameOf(key))?.member,
      values: () => [...members.values()].map(({ member }) => member),
      keys: () => [...members.values()].map(({ key }) => key),
      delete(key: K) {
        const name = nameOf(key);
        // One that was dropped may come back, with the answers that it had.
        const member = members.get(name)?.member ?? dropped.get(name)?.deref();
        member?.clear();
        // A render that has not committed may have it: it comes back, empty, and is no second one of its key.
        if (member && !member._held()) leave(name, member);
      },
    });
  };
}

/**
 * A resource for each key: `const userOf = keyed((id: string) => resource(() => id, fetchUser))` at module
 * level, and `userOf.of(props.id).current` in a component. `make` gives what `resource`, `pages` or a bound
 * resource gives, and runs once for a key.
 */
export const keyed = /* @__PURE__ */ keyedWith((make) => make(), true);
