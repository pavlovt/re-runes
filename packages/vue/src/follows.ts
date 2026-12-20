// What `ReactiveMap` and `ReactiveSet` make their state with: Vue's `reactive`, and on a server that
// built with the plugin, the same with the request guard (`guarded.ts` sets it). It is a module of its
// own so that a browser build does not carry the guard.
import { reactive } from 'vue';

export let follows = <T extends object>(state: T): T => reactive(state) as T;

export function setFollows(make: typeof follows): void {
  follows = make;
}
