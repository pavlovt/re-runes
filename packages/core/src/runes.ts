// `@re-runes/core/runes`: the runes that React, Vue and Angular all have, for a rune file that is
// written once. The plugin or builder of the framework reads an import of it as one of its own
// package (see `ownImports` in vite.ts), so nothing here runs but in a file that none has compiled.
import type { batch as Batch, getAbortSignal as GetAbortSignal, untrack as Untrack } from './index';
import { refused } from './refused';
import type { snapshot } from './snapshot';

interface Declare {
  <T>(initial: T): T;
  <T>(): T | undefined;
}

type EffectFn = () => void | (() => void);

interface Inspection<T extends unknown[]> {
  /** Calls `fn` instead of logging to the console. */
  with(fn: (type: 'init' | 'update', ...values: T) => void): void;
}

interface State extends Declare {
  /** State that is not deep: change it by assigning a new value. */
  raw: Declare;
  /** A plain, serializable copy. */
  snapshot: typeof snapshot;
}

interface Derived {
  <T>(value: T): T;
  /** Like `$derived`, for a computation that needs statements. */
  by: <T>(fn: () => T) => T;
}

interface Effect {
  (fn: EffectFn): void;
  /** Like `$effect`, but earlier: when exactly depends on the framework. */
  pre: (fn: EffectFn) => void;
  /** Effects that no component owns, such as at module level; returns what stops them. */
  root: (fn: EffectFn) => () => void;
  /** Whether what is read here is followed. */
  tracking: () => boolean;
}

/** State: a variable that is followed where it is read. */
export const $state = /* @__PURE__ */ refused<State>('$state', ['raw', 'snapshot']);
/** A value computed from state. */
export const $derived = /* @__PURE__ */ refused<Derived>('$derived', ['by']);
/** Runs a function in the browser when what it reads changes. */
export const $effect = /* @__PURE__ */ refused<Effect>('$effect', ['pre', 'root', 'tracking']);
/** Logs its values when they change. Only in development. */
export const $inspect = /* @__PURE__ */ refused<<T extends unknown[]>(...values: T) => Inspection<T>>('$inspect');
/** Reads in `fn` are not followed. */
export const untrack = /* @__PURE__ */ refused<typeof Untrack>('untrack');
/** Holds back effects until `fn` returns, so that many writes run them once. */
export const batch = /* @__PURE__ */ refused<typeof Batch>('batch');
/** A signal that aborts when the effect or the derived that asks for it runs again or stops. */
export const getAbortSignal = /* @__PURE__ */ refused<typeof GetAbortSignal>('getAbortSignal');
