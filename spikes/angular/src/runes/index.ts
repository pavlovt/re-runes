const uncompiled = (name: string): never => {
  throw new Error(`re-runes: ${name} ran without being compiled`);
};
export const $state = Object.assign(<T>(_initial?: T): T => uncompiled('$state'), {
  raw: <T>(_initial?: T): T => uncompiled('$state.raw'),
  snapshot: <T>(_v: T): T => uncompiled('$state.snapshot'),
});
export const $derived = Object.assign(<T>(_v: T): T => uncompiled('$derived'), { by: <T>(_fn: () => T): T => uncompiled('$derived.by') });
export const $effect = Object.assign((_fn: () => void | (() => void)): void => uncompiled('$effect'), {
  pre: (_fn: () => void | (() => void)): void => uncompiled('$effect.pre'),
  root: (_fn: () => void | (() => void)): (() => void) => uncompiled('$effect.root'),
});
export { untrack, batch, getAbortSignal } from './internal';
