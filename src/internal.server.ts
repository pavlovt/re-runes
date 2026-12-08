// `re-runes/internal` under the `react-server` condition. A Server Component
// renders once and React has no state hooks there, so state is a plain value.
// Nothing here may use a React hook, or import ./react/runes.

import { cache } from 'react';
import { setServerRenderCheck } from './core/guard';
import { Signal, Source, type Cleanup, type EffectFn } from './core/graph';
import { Lazy } from './core/proxy';
import type { DerivedRune, RuneScope, StateRune } from './react/runes';

export type { DerivedRune, RuneScope, StateRune };
export { computed, isTracking } from './core/graph';
export { derivedField, field, lazy, proxy, raw, rawField, snapshot, state } from './core/proxy';
export { accessors, update, updatePre } from './core/helpers';

// React remembers a cached call only while it renders a request, so two calls give
// the same object only then: not in a Server Action or route handler.
const probe = cache(() => ({}));
setServerRenderCheck(() => {
  try {
    return probe() === probe();
  } catch {
    return false;
  }
});

export function useRuneScope(): RuneScope {
  return { seen: new Map() };
}

export function useStateRune<T>(_scope: RuneScope, initial: T): StateRune<T> {
  let value = initial instanceof Lazy ? (initial.create() as T) : initial;
  return {
    get: () => value,
    set: (next) => (value = next),
  };
}

export const useRawRune = useStateRune;

export function useDerivedRune<T>(_scope: RuneScope, fn: () => T): DerivedRune<T> {
  let result: { value: T } | undefined;
  return { get: () => (result ??= { value: fn() }).value };
}

export function useWritableDerivedRune<T>(
  _scope: RuneScope,
  fn: () => T,
  _inputs: unknown[],
): StateRune<T> {
  let result: { value: T } | undefined;
  return {
    get: () => (result ??= { value: fn() }).value,
    set: (next) => (result = { value: next }).value,
  };
}

export function useModuleRune<T>(_scope: RuneScope, value: Signal<T>): StateRune<T>;
export function useModuleRune<T>(_scope: RuneScope, value: Source<T>): DerivedRune<T>;
export function useModuleRune<T>(_scope: RuneScope, value: T): DerivedRune<T>;
export function useModuleRune(_scope: RuneScope, value: unknown): DerivedRune<unknown> {
  if (value instanceof Signal) return value;
  if (value instanceof Source) return value;
  return { get: () => value };
}

export function withRunes<A extends unknown[], R>(inner: (...args: A) => R): (...args: A) => R {
  return inner;
}

export function assertNotRendering(_name: string): void {}

// Effects belong to the browser: nothing here runs them.
export function useInspectRune(_read: () => unknown[], _inputs: unknown[]): void {}
export function inspect(_read: () => unknown[]): void {}
export function useEffectRune(_fn: EffectFn, _inputs: unknown[]): void {}
export const usePreEffectRune = useEffectRune;
export function effect(_fn: EffectFn): void {}
export function effectRoot(_fn: EffectFn): Cleanup {
  return () => {};
}
