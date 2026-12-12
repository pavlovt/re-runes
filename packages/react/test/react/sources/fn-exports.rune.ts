import { $state } from '@re-runes/react';

// A store handed out as an object with a method (`get`), or as a function with a method
// (`getState`), the shapes Zustand-like stores have. Each test reads its own store.
type Sessions = { sessions: { messages: number[] }[] };
const initial = (): Sessions => ({ sessions: [{ messages: [] }] });

function withMethod() {
  const store = $state<Sessions>(initial());
  return { get: () => store };
}
function hook() {
  const store = $state<Sessions>(initial());
  const h = (() => store) as { (): Sessions; getState: () => Sessions };
  h.getState = () => store;
  return h;
}

export const objectInline = withMethod();
export const objectVariable = withMethod();
export const hookCalled = hook();
export const hookProperty = hook();
export const direct = $state<Sessions>(initial());
