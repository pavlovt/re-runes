// Spike: lets Vue track what is read from core's graph (option a).
import { getCurrentInstance, getCurrentScope, onBeforeUnmount, onScopeDispose, shallowRef } from 'vue';
import { graphEffect, untrack } from '@re-runes/core';

const bridges = new WeakMap(); // owner object -> Map(key -> bridge)
const scopes = new WeakMap(); // owner object -> the scope it was made in

function bridgeFor(owner, key, read) {
  let byKey = bridges.get(owner);
  if (!byKey) bridges.set(owner, (byKey = new Map()));
  let b = byKey.get(key);
  if (!b) {
    b = { version: shallowRef(0), read, owners: 0, stop: undefined, attached: new WeakSet() };
    byKey.set(key, b);
  }
  b.read = read;
  return b;
}

function start(b) {
  let first = true;
  b.stop = graphEffect(() => {
    b.read();
    if (first) first = false;
    else untrack(() => b.version.value++); // the core effect saw a change: tell Vue
  });
}

/** Reads `read()`, which reads core state, so that the Vue effect that runs this follows it. */
/** Call where the owner is made, in `setup`: its bridges then stop with the component. */
export function bridgeOwner(owner) {
  const scope = getCurrentScope();
  if (!scope) return owner; // module level: it lives for ever
  scopes.set(owner, scope);
  // `cleanups` is internal to Vue: use onScopeDispose in the real package.
  scope.cleanups.push(() => {
    for (const b of bridges.get(owner)?.values() ?? []) { b.stop?.(); b.stop = undefined; b.dead = true; }
  });
  return owner;
}

export function bridgeRead(owner, key, read) {
  const b = bridgeFor(owner, key, read);
  b.version.value; // Vue tracks this
  if (!b.stop && !b.dead) start(b);
  return read();
}
const globalHolder = {};
export const stats = (owner, key) => bridges.get(owner)?.get(key)?.owners;
