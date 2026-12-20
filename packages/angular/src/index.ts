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

/**
 * State that the template follows. A rune field is not a signal: read and assign it by name (`this.count`, `count = count + 1`), with no `count()`, `.set()` or `.update()`.
 *
 * @example
 * count = $state(0);
 * increment() { this.count++; }
 * @see https://pavlovt.github.io/projects/re-runes/docs/angular-coming-from-signals/
 */
export const $state = /* @__PURE__ */ Object.assign((() => uncompiled('$state')) as Declare, {
  /**
   * State that is not deep: change it by assigning a new value, since `rows.push(1)` shows nothing.
   *
   * @example
   * rows = $state.raw<number[]>([]);
   * add() { this.rows = [...this.rows, 1]; }
   * @see https://pavlovt.github.io/projects/re-runes/docs/angular-coming-from-signals/
   */
  raw: (() => uncompiled('$state.raw')) as Declare,
  /**
   * A plain, serializable copy, for `structuredClone`, a request body or the JSON of a class instance.
   *
   * @example
   * const copy = $state.snapshot(todos);
   * @see https://pavlovt.github.io/projects/re-runes/docs/angular-coming-from-signals/
   */
  snapshot,
});

/**
 * A value computed from state, always up to date; it is not a signal either, so read it by name.
 *
 * @example
 * count = $derived(this.items.length);
 * @see https://pavlovt.github.io/projects/re-runes/docs/angular-derived-and-effect/#derived
 */
export const $derived = /* @__PURE__ */ Object.assign(
  (() => uncompiled('$derived')) as <T>(value: T) => T,
  {
    /**
     * Like `$derived`, for a computation that needs statements.
     *
     * @example
     * total = $derived.by(() => this.items.reduce((sum, item) => sum + item.price, 0));
     * @see https://pavlovt.github.io/projects/re-runes/docs/angular-derived-and-effect/#derived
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
 * @see https://pavlovt.github.io/projects/re-runes/docs/angular-derived-and-effect/
 */
export const $inspect = /* @__PURE__ */ (() => uncompiled('$inspect')) as <T extends unknown[]>(...values: T) => Inspection<T>;

/**
 * Runs after Angular has rendered, in the browser only.
 * Write it in a constructor or a field initializer (not `ngOnInit`), or inside `$effect.root`.
 *
 * @example
 * constructor() { $effect(() => { document.title = this.title; }); }
 * @see https://pavlovt.github.io/projects/re-runes/docs/angular-derived-and-effect/#effect
 */
export const $effect = /* @__PURE__ */ Object.assign(
  (() => uncompiled('$effect')) as (fn: EffectFn) => void,
  {
    /**
     * Like `$effect`, but runs before the component is checked, so it can measure the layout as it was.
     *
     * @example
     * constructor() { $effect.pre(() => { if (this.list.length) this.atBottom = this.box.scrollTop + this.box.clientHeight >= this.box.scrollHeight; }); }
     * @see https://pavlovt.github.io/projects/re-runes/docs/angular-derived-and-effect/#effect
     */
    pre: (() => uncompiled('$effect.pre')) as (fn: EffectFn) => void,
    /**
     * Effects that no component owns, such as at module level; returns what stops them.
     *
     * @example
     * const stop = $effect.root(() => { $effect(() => console.log(count)); });
     * @see https://pavlovt.github.io/projects/re-runes/docs/angular-derived-and-effect/#effect
     */
    root: (() => uncompiled('$effect.root')) as (fn: EffectFn) => () => void,
    /**
     * Whether what is read here is followed: true in a `$derived`, an effect or a template.
     *
     * @example
     * const mode = $effect.tracking() ? 'followed' : 'read once';
     * @see https://pavlovt.github.io/projects/re-runes/docs/angular-derived-and-effect/#effect
     */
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
      // An app that does not become stable is no longer hydrating either.
      const done = () => {
        setHydrating(false);
        finishHydration();
      };
      void inject(ApplicationRef).whenStable().then(done, done);
    }),
  ]);
}
