// On the server, module state is shared by every request. Changing it while a
// component renders there would show one user's data to another, so it is refused,
// in production too. In development the same writes throw in the browser as well,
// where they would update other components in the middle of a render.

import { cache } from 'react';

// Not `window`, which some servers define.
export const SERVER = typeof document === 'undefined';

// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

// In development, state created outside components may not change while a
// component renders: other components would update in the middle of it.
let renderCheck: () => boolean = () => false;
/** In development: state created outside any component. */
const outside = new WeakSet<object>();

/** Lets the React layer say whether a component is rendering. */
export function setWriteRenderCheck(check: () => boolean): void {
  renderCheck = check;
}

/** How many components are being called. */
let depth = 0;

// A Server Component is not called through `inComponent`. React remembers a cached
// call only while it renders a request, so two calls give the same object only then:
// not in a Server Action or route handler, and never with the React that renders in
// the browser or to HTML. This is not set up by whoever builds for the server: a
// bundler may leave out a module that is only passed through, with what it would do.
const probe = cache(() => ({}));
let alsoRendering = (): boolean => {
  try {
    return probe() === probe();
  } catch {
    return false;
  }
};
/** State that was not created during a render. */
const shared = new WeakSet<object>();

const rendering = () => depth > 0 || alsoRendering();

/** Calls a component. */
export function inComponent<R>(render: () => R): R {
  depth++;
  try {
    return render();
  } finally {
    depth--;
  }
}

/** Lets a test say that a request is being rendered. */
export function setServerRenderCheck(check: () => boolean): void {
  alsoRendering = check;
}

export function created(state: object): void {
  if (SERVER && !rendering()) shared.add(state);
  if (DEV && depth === 0 && !alsoRendering()) outside.add(state);
}

/** For a part of a state object that is only wrapped when first reached. */
export function inherit(from: object, part: object): void {
  if (shared.has(from)) shared.add(part);
  else shared.delete(part);
  if (DEV && outside.has(from)) outside.add(part);
  else if (DEV) outside.delete(part);
}

export function isShared(state: object): boolean {
  return shared.has(state);
}

export function checkWrite(state: object): void {
  if (SERVER && shared.has(state) && rendering()) {
    throw new Error(
    're-runes: module-level state was changed while rendering on the server. It is shared by every ' +
      'request, so this would show one user what another did. Change it in a Server Action or route ' +
      'handler, or keep the data of a request in props or in $state of a component.',
    );
  }
  if (DEV && outside.has(state) && renderCheck()) {
    throw new Error(
      're-runes: shared state was changed while a component was rendering, which would update ' +
        'other components in the middle of it. Change it in an event handler or an $effect.',
    );
  }
}
