// The runes. The transform rewrites every use of them, so at run time they only
// exist to explain what went wrong when a file was not transformed.
import { snapshot } from './core/proxy';

export { untrack } from './core/graph';
export { useFactory } from './react/runes';

function uncompiled(name: string): never {
  throw new Error(
    `re-runes: ${name} ran without being compiled. Set up the bundler plugin (withReRunes() for ` +
      'Next.js), or check that it processes this file.',
  );
}

interface Declare {
  <T>(initial: T): T;
  <T>(): T | undefined;
}

type EffectFn = () => void | (() => void);

export const $state = /* @__PURE__ */ Object.assign((() => uncompiled('$state')) as Declare, {
  raw: (() => uncompiled('$state.raw')) as Declare,
  /** A plain, serializable copy. */
  snapshot,
});

export const $derived = /* @__PURE__ */ Object.assign(
  (() => uncompiled('$derived')) as <T>(value: T) => T,
  { by: (() => uncompiled('$derived.by')) as <T>(fn: () => T) => T },
);

export const $effect = /* @__PURE__ */ Object.assign(
  (() => uncompiled('$effect')) as (fn: EffectFn) => void,
  {
    pre: (() => uncompiled('$effect.pre')) as (fn: EffectFn) => void,
    root: (() => uncompiled('$effect.root')) as (fn: EffectFn) => () => void,
  },
);
