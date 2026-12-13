// Which effects stop together. An effect belongs to what was running when it was
// created: another effect's run, an $effect.root, or a component that made it
// through useFactory.

import { batch, effect as run, untrack, type Cleanup, type EffectFn, type Scheduler } from './graph';

interface Owner {
  add(fn: EffectFn): void;
}

let current: Owner | null = null;

function within<T>(owner: Owner, fn: () => T): T {
  const previous = current;
  current = owner;
  try {
    return fn();
  } finally {
    current = previous;
  }
}

/** Effects that run now, and again through `scheduler` if there is one. */
class Group implements Owner {
  private disposers: Cleanup[] = [];

  constructor(private readonly scheduler?: Scheduler) {}

  add(fn: EffectFn): void {
    this.disposers.push(run(owned(fn, this.scheduler), this.scheduler));
  }

  dispose(): void {
    const disposers = this.disposers;
    this.disposers = [];
    // Together, so that what one cleanup writes is seen by the effects that are left only once.
    batch(() => {
      let failure: { error: unknown } | null = null;
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (error) {
          failure ??= { error };
        }
      }
      if (failure) throw failure.error;
    });
  }
}

/** Disposes `group` and runs `last`, whatever either throws; then throws the first error. */
function disposeAll(group: Group, last: void | Cleanup, runLast: (fn: Cleanup) => void): void {
  let failure: { error: unknown } | null = null;
  try {
    group.dispose();
  } catch (error) {
    failure = { error };
  }
  if (typeof last === 'function') {
    try {
      runLast(last);
    } catch (error) {
      failure ??= { error };
    }
  }
  if (failure) throw failure.error;
}

/** Makes each run of `fn` the owner of the effects that it creates. */
export function owned(fn: EffectFn, scheduler?: Scheduler): EffectFn {
  return () => {
    const group = new Group(scheduler);
    let cleanup: void | Cleanup;
    try {
      cleanup = within(group, fn);
    } catch (error) {
      group.dispose();
      throw error;
    }
    return () => disposeAll(group, cleanup, (fn) => fn());
  };
}

export function hasOwner(): boolean {
  return current !== null;
}

/** `$effect` outside a component's own body. */
export function effect(fn: EffectFn): void {
  if (!current) {
    throw new Error(
      're-runes: this $effect needs an owner. It was created at module level, in an event handler ' +
        'or while rendering. Create it inside $effect.root(() => { … }), or call its factory ' +
        'with useFactory.',
    );
  }
  current.add(fn);
}

/** `$effect.root`: effects that live until the returned function is called. */
export function effectRoot(fn: EffectFn): Cleanup {
  const group = new Group();
  let cleanup: void | Cleanup;
  try {
    cleanup = untrack(() => batch(() => within(group, fn)));
  } catch (error) {
    group.dispose();
    throw error;
  }
  return () => {
    const last = cleanup;
    cleanup = undefined;
    batch(() => disposeAll(group, last, (fn) => untrack(fn)));
  };
}

/** Runs `create` and holds its effects back until `start` is called. */
export function deferred<T>(create: () => T): {
  value: T;
  start: (scheduler?: Scheduler) => Cleanup;
} {
  const fns: EffectFn[] = [];
  const value = within({ add: (fn) => fns.push(fn) }, create);
  return {
    value,
    start(scheduler) {
      const group = new Group(scheduler);
      try {
        batch(() => {
          for (const fn of fns) group.add(fn);
        });
      } catch (error) {
        group.dispose();
        throw error;
      }
      return () => group.dispose();
    },
  };
}
