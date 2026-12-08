// `re-runes/internal` under the `react-server` condition. A Server Component
// renders once and React has no state hooks there, so state is a plain value.
// Nothing here may import react or ./react/runes.

import { Signal, Source, type Cleanup, type EffectFn } from './core/graph';
import { Lazy } from './core/proxy';
import type { DerivedRune, RuneScope, StateRune } from './react/runes';

export type { DerivedRune, RuneScope, StateRune };
export { computed } from './core/graph';
export { derivedField, field, lazy, proxy, raw, rawField, snapshot, state } from './core/proxy';
export { accessors, update, updatePre } from './core/helpers';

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
  return { get: fn };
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
export function useEffectRune(_fn: EffectFn, _inputs: unknown[]): void {}
export const usePreEffectRune = useEffectRune;
export function effect(_fn: EffectFn): void {}
export function effectRoot(_fn: EffectFn): Cleanup {
  return () => {};
}
