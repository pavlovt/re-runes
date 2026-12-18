// The runes. The transform rewrites every use of them, so at run time they only
// exist to explain what went wrong when a file was not transformed.
import { ApplicationRef, inject, makeEnvironmentProviders, provideAppInitializer, type EnvironmentProviders } from '@angular/core';
import { setHydrating } from '@re-runes/core';
import { finishHydration } from './bridge';
import { snapshot } from './internal';

export { batch, getAbortSignal, untrack } from './internal';

function uncompiled(name: string): never {
  throw new Error(
    `re-runes: ${name} ran without being compiled. Use the builders of @re-runes/angular in angular.json ` +
      '(`ng add @re-runes/angular` does it), or check that they process this file.',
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
export const $inspect = /* @__PURE__ */ (() => uncompiled('$inspect')) as <T extends unknown[]>(...values: T) => Inspection<T>;

/**
 * Runs after Angular has rendered, in the browser only. Call it where Angular allows an effect
 * (a constructor or a field initializer), or inside `$effect.root`.
 */
export const $effect = /* @__PURE__ */ Object.assign(
  (() => uncompiled('$effect')) as (fn: EffectFn) => void,
  {
    /** Runs before the component is checked. */
    pre: (() => uncompiled('$effect.pre')) as (fn: EffectFn) => void,
    /** Effects that no component owns. Returns what stops them. */
    root: (() => uncompiled('$effect.root')) as (fn: EffectFn) => () => void,
    /** Whether what is read here is followed: true in a `$derived`, an effect or a template. */
    tracking: (() => uncompiled('$effect.tracking')) as () => boolean,
  },
);

/**
 * For an app that was rendered on the server: `providers: [provideRunes()]`. Until the app is
 * stable after hydration, values from the browser (`MediaQuery`, the window values,
 * `persisted`) are what the server gave, so that the HTML matches.
 */
export function provideRunes(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideAppInitializer(() => {
      if (typeof document === 'undefined' || !document.querySelector('[ng-server-context]')) return;
      setHydrating(true);
      void inject(ApplicationRef)
        .whenStable()
        .then(() => {
          setHydrating(false);
          finishHydration();
        });
    }),
  ]);
}
