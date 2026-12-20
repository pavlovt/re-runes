// `@re-runes/react/internal` under the `react-server` condition. A Server Component
// renders once and React has no state hooks there, so state is a plain value.
// Nothing here may use a React hook, or import ./react/runes.

import { Signal, Source, type Cleanup, type EffectFn, Lazy } from '@re-runes/core';
import type { DerivedRune, RuneScope, StateRune } from './react/runes';
import { serverRenderCheck } from './react/request';

serverRenderCheck();

export type { DerivedRune, RuneScope, StateRune };
export { computed, isTracking } from '@re-runes/core';
export { derivedField, field, lazy, proxy, raw, rawField, snapshot, state } from '@re-runes/core';
export { accessors, update, updatePre } from '@re-runes/core';
export { moduleEnd, moduleResume, moduleStart, moduleWait } from '@re-runes/core';

interface Cell {
  version: number;
}

type Deps = Map<Cell, number>;

let active: Deps | null = null;

function track(cell: Cell): void {
  active?.set(cell, cell.version);
}

function outdated(deps: Deps): boolean {
  for (const [cell, seen] of deps) if (cell.version !== seen) return true;
  return false;
}

export function useRuneScope(): RuneScope {
  return { seen: new Map() };
}

export function useStateRune<T>(_scope: RuneScope, initial: T): StateRune<T> {
  let value = initial instanceof Lazy ? (initial.create() as T) : initial;
  const cell: Cell = { version: 0 };
  return {
    get: () => {
      track(cell);
      return value;
    },
    set: (next) => {
      if (!Object.is(value, next)) {
        value = next;
        cell.version++;
      }
      return next;
    },
  };
}

export const useRawRune = useStateRune;

/**
 * A `$derived` that is read once or twice in a render computes on each read: it
 * cannot tell when a signal it read, or something deep in an object, was written,
 * and a server render runs once. Only a value that was assigned to it is kept,
 * until the local state it was computed from is written.
 */
function serverDerived<T>(fn: () => T): StateRune<T> {
  let written: { value: T; deps: Deps } | undefined;
  const read = (): T => {
    if (written) {
      if (!outdated(written.deps)) {
        // What it was computed from is what a reader of it depends on.
        for (const [cell, seen] of written.deps) active?.set(cell, seen);
        return written.value;
      }
      written = undefined;
    }
    return fn();
  };
  return {
    get: read,
    set: (next) => {
      const deps: Deps = new Map();
      const outer = active;
      active = deps;
      try {
        fn();
      } finally {
        active = outer;
      }
      written = { value: next, deps };
      return next;
    },
  };
}

export function useDerivedRune<T>(_scope: RuneScope, fn: () => T, _inputs?: unknown[]): DerivedRune<T> {
  const { get } = serverDerived(fn);
  return { get };
}

export function useWritableDerivedRune<T>(
  _scope: RuneScope,
  fn: () => T,
  _inputs: unknown[],
): StateRune<T> {
  return serverDerived(fn);
}

export function useModuleRune<T>(_scope: RuneScope, value: Signal<T>): StateRune<T>;
export function useModuleRune<T>(_scope: RuneScope, value: Source<T>): DerivedRune<T>;
export function useModuleRune<T>(_scope: RuneScope, value: T, _keys?: readonly string[]): DerivedRune<T>;
export function useModuleRune(_scope: RuneScope, value: unknown): DerivedRune<unknown> {
  if (value instanceof Signal) return value;
  if (value instanceof Source) return value;
  return { get: () => value };
}

export function useModuleFunction(scope: RuneScope, value: unknown): DerivedRune<unknown> {
  return useModuleRune(scope, value);
}

export function withRunes<F extends (...args: never[]) => unknown>(inner: F): F {
  return inner;
}

export function assertNotRendering(_name: string): void {}

export function trace(_label: string): void {}

// Effects belong to the browser: nothing here runs them, or compares what they use.
export function fresh(value: unknown): unknown {
  return value;
}
export function useInspectRune(_read: () => unknown[], _inputs: unknown[]): void {}
export function inspect(_read: () => unknown[]): void {}
export function useEffectRune(_fn: EffectFn, _inputs: unknown[]): void {}
export const usePreEffectRune = useEffectRune;
export function effect(_fn: EffectFn): void {}
export function effectRoot(_fn: EffectFn): Cleanup {
  return () => {};
}
