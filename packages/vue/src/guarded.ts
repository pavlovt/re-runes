// What the compiled code of a server build imports instead of `ref`, `shallowRef` and `reactive`
// from `vue`: the same, with a check on every write. State that was made before any request
// (in a module) is shared by every request, and a write to it while a request renders is refused
// (`@re-runes/core`, `guard.ts`). A request is rendering while a component is: Vue knows the
// instance that runs `setup` and `render`. In the browser nothing here is used: the plugin picks
// this module only for the server build. It also tells `ReactiveMap` and `ReactiveSet` to be guarded,
// which only a file that the plugin compiled for the server does (it imports this module).

import { checkWrite, created, SERVER, setServerRenderCheck } from '@re-runes/core';
import { customRef, getCurrentInstance, isRef, reactive as vueReactive, type Ref, type ShallowRef, type UnwrapNestedRefs } from 'vue';
import { setFollows } from './follows';
import { guard, isGuard } from './guard-object';

export { computed, markRaw } from 'vue';
// The server build marks the body of each module (`moduleMarkers` of the compiler), see core's `guard.ts`.
export { moduleEnd, moduleResume, moduleStart, moduleWait } from '@re-runes/core';

if (SERVER) {
  setServerRenderCheck(() => getCurrentInstance() !== null);
  setFollows((state) => guard(vueReactive(state) as typeof state));
}

/**
 * What the `v-for` of a compiled template goes through (`vite.ts`). Vue's `renderList`, and the server
 * renderer's from Vue 3.5.49, read a reactive array without its proxy, and so without the guard: they are
 * given a copy that holds the guarded items.
 */
export const listSource = <T>(source: T): T => (Array.isArray(source) && isGuard(source) ? (source.slice() as T) : source);

export function reactive<T extends object>(initial: T): UnwrapNestedRefs<T> {
  const state = vueReactive(initial);
  return (state === (initial as unknown) ? state : guard(state)) as UnwrapNestedRefs<T>;
}

function handle<T>(initial: T, convert: (value: T) => T): Ref<T> {
  let value = convert(initial);
  const ref: Ref<T> = customRef((track, trigger) => ({
    get() {
      track();
      return value;
    },
    set(next: T) {
      checkWrite(ref);
      const converted = convert(next);
      if (Object.is(converted, value)) return;
      value = converted;
      trigger();
    },
  }));
  created(ref);
  return ref;
}

export function ref<T>(initial: T): Ref<T> {
  // Vue's `ref` of a ref is that ref.
  if (isRef(initial)) return initial as Ref<T>;
  return handle(initial, (value) => (value !== null && typeof value === 'object' ? (reactive(value as object) as T) : value));
}

export function shallowRef<T>(initial: T): ShallowRef<T> {
  if (isRef(initial)) return initial as unknown as ShallowRef<T>;
  return handle(initial, (value) => value) as ShallowRef<T>;
}
