// The runes. The transform rewrites every use of them, so at run time they only
// exist to explain what went wrong when a file was not transformed.
import { inject, provide, type App } from 'vue';
import { setHydrating } from '@re-runes/core';
import { finishHydration, setAppHydrating } from './bridge';
import { snapshot } from './internal';

export { batch, getAbortSignal, untrack } from './internal';

function uncompiled(name: string): never {
  throw new Error(
    `re-runes: ${name} ran without being compiled. Add the plugin to the Vite config ` +
      '(`import reRunes from \'@re-runes/vue/vite\'`, before the Vue plugin), or check that it processes this file.',
  );
}

// A boolean literal is a `boolean`: `vue-tsc` takes `let on = $state(false)` for the constant `false` in a
// template, which could not assign `true`. Other types are what was given.
type Widen<T> = boolean extends T ? T : [T] extends [boolean] ? boolean : T;

interface Declare {
  <T>(initial: T): Widen<T>;
  <T>(): T | undefined;
}

type EffectFn = () => void | (() => void);

interface Inspection<T extends unknown[]> {
  /** Calls `fn` instead of logging to the console. */
  with(fn: (type: 'init' | 'update', ...values: T) => void): void;
}

/**
 * State that the template follows: read it and assign to it like a variable.
 * A `$state` variable has no `.value`, so give `watch` and composables a getter (`watch(() => count, …)`), not the variable.
 *
 * @example
 * let count = $state(0);
 * count++;
 * @see https://pavlovt.github.io/projects/re-runes/docs/vue-coming-from-ref-reactive/
 */
export const $state = /* @__PURE__ */ Object.assign((() => uncompiled('$state')) as Declare, {
  /**
   * State that is not deep, a `shallowRef`: change it by assigning a new value, since `rows.push(1)` shows nothing.
   *
   * @example
   * let rows = $state.raw<number[]>([]);
   * rows = [...rows, 1];
   * @see https://pavlovt.github.io/projects/re-runes/docs/vue-coming-from-ref-reactive/
   */
  raw: (() => uncompiled('$state.raw')) as Declare,
  /**
   * A plain, serializable copy, for `structuredClone`, a request body or the JSON of a class instance.
   *
   * @example
   * const copy = $state.snapshot(todos);
   * @see https://pavlovt.github.io/projects/re-runes/docs/vue-coming-from-ref-reactive/
   */
  snapshot,
});

/**
 * A value computed from state, always up to date; there is no `.value` and no dependency list.
 *
 * @example
 * const count = $derived(items.length);
 * @see https://pavlovt.github.io/projects/re-runes/docs/vue-derived-and-effect/#derived
 */
export const $derived = /* @__PURE__ */ Object.assign(
  (() => uncompiled('$derived')) as <T>(value: T) => T,
  {
    /**
     * Like `$derived`, for a computation that needs statements.
     *
     * @example
     * const total = $derived.by(() => items.reduce((sum, item) => sum + item.price, 0));
     * @see https://pavlovt.github.io/projects/re-runes/docs/vue-derived-and-effect/#derived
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
 * @see https://pavlovt.github.io/projects/re-runes/docs/vue-derived-and-effect/#inspecttrace
 */
export const $inspect = /* @__PURE__ */ Object.assign(
  (() => uncompiled('$inspect')) as <T extends unknown[]>(...values: T) => Inspection<T>,
  {
    /** The first statement of a function given to `$effect` or `$effect.pre`: logs why it runs again. Only in development. */
    trace: ((_label?: string) => uncompiled('$inspect.trace')) as (label?: string) => void,
  },
);

/**
 * Runs once at the start and after every change to what it reads, for work outside Vue; it does not run on the server.
 * It is not `watch`: it has no previous value.
 *
 * @example
 * $effect(() => { document.title = title; });
 * @see https://pavlovt.github.io/projects/re-runes/docs/vue-derived-and-effect/#effect
 */
export const $effect = /* @__PURE__ */ Object.assign(
  (() => uncompiled('$effect')) as (fn: EffectFn) => void,
  {
    /**
     * Like `$effect`, but runs before the DOM changes, so it can measure the layout as it was.
     *
     * @example
     * $effect.pre(() => { if (list.length) atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight; });
     * @see https://pavlovt.github.io/projects/re-runes/docs/vue-derived-and-effect/#effect
     */
    pre: (() => uncompiled('$effect.pre')) as (fn: EffectFn) => void,
    /**
     * Effects that no component owns, such as at module level; returns what stops them.
     *
     * @example
     * const stop = $effect.root(() => { $effect(() => console.log(count)); });
     * @see https://pavlovt.github.io/projects/re-runes/docs/vue-derived-and-effect/#effect
     */
    root: (() => uncompiled('$effect.root')) as (fn: EffectFn) => () => void,
    /**
     * Whether what is read here is followed: true in a `$derived`, an effect or a template.
     *
     * @example
     * const mode = $effect.tracking() ? 'followed' : 'read once';
     * @see https://pavlovt.github.io/projects/re-runes/docs/vue-derived-and-effect/#effect
     */
    tracking: (() => uncompiled('$effect.tracking')) as () => boolean,
  },
);

/**
 * State for a part of the app, made when its provider is set up, so that on the server
 * each request has its own. `provideStore(initial)` goes in the `setup` of a component
 * that is above the users, and `useStore()` in the ones below.
 */
export function createContextStore<P, T>(
  create: (initial: P) => T,
): [provideStore: (...args: undefined extends P ? [initial?: P] : [initial: P]) => T, useStore: () => T] {
  const key = Symbol('re-runes.store');
  return [
    (...args) => {
      const store = create(args[0] as P);
      provide(key, store);
      return store;
    },
    () => {
      const store = inject<T | undefined>(key, undefined);
      if (store === undefined) {
        throw new Error('re-runes: this component uses a context store, so call its provideStore in a component above it, for example in the root.');
      }
      return store;
    },
  ];
}

/**
 * For an app that was rendered on the server: `createSSRApp(App).use(hydration).mount('#app')`.
 * Until the first update after the mount, values from the browser (`MediaQuery`, the window
 * values, `persisted`) are what the server gave, so that the HTML matches.
 */
export const hydration = {
  install(app: App): void {
    const mount = app.mount.bind(app) as (...args: unknown[]) => unknown;
    app.mount = ((...args: unknown[]) => {
      setHydrating(true);
      setAppHydrating(true);
      try {
        return mount(...args);
      } finally {
        // After the first render the values may be read as they are, and followed again.
        Promise.resolve().then(() => {
          setHydrating(false);
          setAppHydrating(false);
          finishHydration();
        });
      }
    }) as App['mount'];
  },
};
