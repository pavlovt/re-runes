// `@re-runes/react/internal` under the `react-server` condition. A Server Component
// renders once and React has no state hooks there, so state is a plain value.
// Nothing here may use a React hook, or import ./react/runes.

import {
  Signal,
  Source,
  type Cleanup,
  type EffectFn,
  Lazy,
  computed as coreComputed,
  raw as coreRaw,
  state as coreState,
} from '@re-runes/core';
import type { DerivedRune, RuneScope, StateRune } from './react/runes';
import { serverRenderCheck } from './react/request';

serverRenderCheck();

export type { DerivedRune, RuneScope, StateRune };
export { computed } from '@re-runes/core';
export { derivedField, field, lazy, proxy, raw, rawField, snapshot, state } from '@re-runes/core';
export { accessors, update, updatePre } from '@re-runes/core';
export { moduleEnd, moduleResume, moduleStart, moduleWait } from '@re-runes/core';

/** Nothing here runs again, so a `$derived` is not tracking, as the docs say. */
export function isTracking(): boolean {
  return false;
}

export function useRuneScope(): RuneScope {
  return { seen: new Map() };
}

// State made while a request renders is the request's own, so writing it is allowed.
// It is a core signal, so that a `$derived` hears of a write however deep, as in the browser.
export function useStateRune<T>(_scope: RuneScope, initial: T): StateRune<T> {
  return coreState(initial instanceof Lazy ? (initial.create() as T) : initial);
}

export function useRawRune<T>(_scope: RuneScope, initial: T): StateRune<T> {
  return coreRaw(initial instanceof Lazy ? (initial.create() as T) : initial);
}

/**
 * Computed once, and again when what it read changes, as in the browser. A value
 * that was assigned to it is kept until that happens.
 */
function serverDerived<T>(fn: () => T): StateRune<T> {
  const live = coreComputed(fn);
  const written = coreRaw<{ value: T; version: number } | undefined>(undefined);
  const view = coreComputed(() => {
    const value = live.get();
    const own = written.get();
    return own && own.version === live.version ? own.value : value;
  });
  return {
    get: () => view.get(),
    set: (next) => {
      live.get();
      written.set({ value: next, version: live.version });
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
  fn: (...args: any[]) => T,
  _paths: unknown[][],
  args: unknown[] = [],
): StateRune<T> {
  return serverDerived(() => fn(...args));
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
