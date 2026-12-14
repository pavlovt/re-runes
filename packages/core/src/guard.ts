// On the server, module state is shared by every request. Changing it while a
// component renders there would show one user's data to another, so it is refused,
// in production too. In development the same writes throw in the browser as well,
// where they would update other components in the middle of a render.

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

/** How many module bodies are running; see `moduleStart`. */
let moduleDepth = 0;

/**
 * Start and end of the body of a module that makes state. It is module code,
 * though a bundler may first run it while a component renders, as Next.js does on
 * the server when React resolves a reference to a client module. The render check
 * does not hold for it. A body that throws leaves its start unmatched; the module
 * has failed to load then.
 */
export function moduleStart(): void {
  moduleDepth++;
}

export function moduleEnd(): void {
  if (moduleDepth > 0) moduleDepth--;
}

/** Whether the code that runs is the body of a module that said so. */
export const inModule = (): boolean => moduleDepth > 0;

/** Lets the React layer say whether a component is rendering. */
export function setWriteRenderCheck(check: () => boolean): void {
  renderCheck = check;
}

/** How many components are being called. */
let depth = 0;

// A Server Component is not called through `inComponent`, so the framework package
// says whether a request is rendering (React does it with `cache()`, in
// `packages/react/src/react/request.ts`). It is not done by a module that only runs for its side
// effects: a bundler may leave such a module out, with what it would do.
let alsoRendering = (): boolean => false;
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

/** Lets the framework layer, or a test, say that a request is being rendered. */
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
  if (DEV && outside.has(state) && !inModule() && renderCheck()) {
    throw new Error(
      're-runes: shared state was changed while a component was rendering, which would update ' +
        'other components in the middle of it. Change it in an event handler or an $effect.',
    );
  }
}
