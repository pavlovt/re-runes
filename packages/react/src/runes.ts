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

export const $state = /* @__PURE__ */ Object.assign((() => uncompiled('$state')) as Declare, {
  raw: (() => uncompiled('$state.raw')) as Declare,
  /** A plain, serializable copy. */
  snapshot,
});

export const $derived = /* @__PURE__ */ Object.assign(
  (() => uncompiled('$derived')) as <T>(value: T) => T,
  { by: (() => uncompiled('$derived.by')) as <T>(fn: () => T) => T },
);

/** Logs the values when they change. Only in development, and only in the browser. */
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

export const $effect = /* @__PURE__ */ Object.assign(
  (() => uncompiled('$effect')) as (fn: EffectFn) => void,
  {
    pre: (() => uncompiled('$effect.pre')) as (fn: EffectFn) => void,
    root: (() => uncompiled('$effect.root')) as (fn: EffectFn) => () => void,
    /** Whether state read here is followed: true in an effect or a derived. */
    tracking: (() => uncompiled('$effect.tracking')) as () => boolean,
  },
);
