// The runes. The transform rewrites every use of them, so at run time they only
// exist to explain what went wrong when a file was not transformed.
import { snapshot } from '@re-runes/core';

/** Holds back effects until `fn` returns, so that many writes run them once. */
export { batch, getAbortSignal, untrack } from '@re-runes/core';

function uncompiled(name: string): never {
  throw new Error(
    `re-runes: ${name} ran without being compiled. Set up the bundler plugin (withReRunes() for ` +
      'Next.js, @re-runes/react/vite for Vite), or check that it processes this file.',
  );
}

interface Declare {
  <T>(initial: T): T;
  <T>(): T | undefined;
}

type EffectFn = () => void | (() => void);

interface Inspection<T extends unknown[]> {
  /** Calls `fn` instead of logging to the console. */
  with(fn: (type: 'init' | 'update', ...values: T) => void): void;
}

/**
 * State that the screen follows: read it like a variable, assign to it like a variable.
 * State read while rendering is a read-only snapshot: write through the state in handlers (`todos[0]!.done = true`), and do not destructure it.
 * Outside a component, `$state` goes in a `*.rune.ts` file.
 *
 * @example
 * const todos = $state([{ id: 1, done: false }]);
 * onClick={() => (todos[0]!.done = true)}
 * @see https://pavlovt.github.io/projects/re-runes/docs/state/
 */
export const $state = /* @__PURE__ */ Object.assign((() => uncompiled('$state')) as Declare, {
  /**
   * State that is not deep: change it by assigning a new value, since `rows.push(1)` shows nothing.
   *
   * @example
   * let rows = $state.raw<number[]>([]);
   * rows = [...rows, 1];
   * @see https://pavlovt.github.io/projects/re-runes/docs/state/
   */
  raw: (() => uncompiled('$state.raw')) as Declare,
  /**
   * A plain, serializable copy, for `structuredClone`, storage, Server Actions or a library.
   *
   * @example
   * localStorage.setItem('rows', JSON.stringify($state.snapshot(rows)));
   * @see https://pavlovt.github.io/projects/re-runes/docs/state/
   */
  snapshot,
});

/**
 * A value computed from state, props or other values, always up to date.
 * There is no dependency array, so use it instead of `useMemo`, and do not destructure it.
 *
 * @example
 * const count = $derived(items.length);
 * @see https://pavlovt.github.io/projects/re-runes/docs/derived/
 */
export const $derived = /* @__PURE__ */ Object.assign(
  (() => uncompiled('$derived')) as <T>(value: T) => T,
  {
    /**
     * Like `$derived`, for a computation that needs statements.
     *
     * @example
     * const total = $derived.by(() => items.reduce((sum, item) => sum + item.price, 0));
     * @see https://pavlovt.github.io/projects/re-runes/docs/derived/
     */
    by: (() => uncompiled('$derived.by')) as <T>(fn: () => T) => T,
  },
);

/**
 * Logs the values when they change. Only in development, and only in the browser.
 * Give it the state itself, and it logs again when the state changes deeply.
 *
 * @example
 * $inspect(todos);
 * @see https://pavlovt.github.io/projects/re-runes/docs/inspect/
 */
export const $inspect = /* @__PURE__ */ Object.assign(
  (() => uncompiled('$inspect')) as <T extends unknown[]>(...values: T) => Inspection<T>,
  {
    /**
     * As the first statement of an effect's or a derived's function, logs why it
     * runs. Only in development, and only in the browser.
     */
    trace: (() => uncompiled('$inspect.trace')) as (label?: string) => void,
  },
);

/**
 * Runs code after the screen has updated, to keep something outside React in step.
 * There is no dependency array: it follows what it reads before the first `await`, and the function it returns cleans up.
 *
 * @example
 * $effect(() => { document.title = title; });
 * @see https://pavlovt.github.io/projects/re-runes/docs/effect/
 */
export const $effect = /* @__PURE__ */ Object.assign(
  (() => uncompiled('$effect')) as (fn: EffectFn) => void,
  {
    /**
     * An effect that runs after React has changed the DOM, before the browser paints.
     *
     * @example
     * $effect.pre(() => { box.scrollTop = box.scrollHeight; });
     * @see https://pavlovt.github.io/projects/re-runes/docs/effect/
     */
    pre: (() => uncompiled('$effect.pre')) as (fn: EffectFn) => void,
    /**
     * Effects that no component owns, such as at module level; returns what stops them.
     * In a component it is a compile error.
     *
     * @example
     * const stop = $effect.root(() => { $effect(() => console.log(count)); });
     * @see https://pavlovt.github.io/projects/re-runes/docs/effect/
     */
    root: (() => uncompiled('$effect.root')) as (fn: EffectFn) => () => void,
    /**
     * Whether state read here is followed: true in an effect or a derived, false while a component renders.
     *
     * @example
     * const mode = $effect.tracking() ? 'followed' : 'read once';
     * @see https://pavlovt.github.io/projects/re-runes/docs/effect/
     */
    tracking: (() => uncompiled('$effect.tracking')) as () => boolean,
  },
);
