// On the server, module state is shared by every request. Changing it while a
// component renders there would show one user's data to another, so it is refused,
// in production too. In development the same writes throw in the browser as well,
// where they would update other components in the middle of a render.

import { onServer } from './server';

/** Read once: what depends on it is set up when the module loads. */
export const SERVER = onServer();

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
 * Start and end of the body of a module that makes state: the compiler emits them, and a bundler
 * may first run the body while a request renders (a lazy route of Angular, or a client module that
 * Next.js resolves during a render). What is made between them is module state, shared by every
 * request, whatever renders at that time; and the render check does not hold for the body, which
 * may write to its own state and to the state of start-up (module init runs once per process).
 *
 * A body that throws never reaches its end. So a start holds for the synchronous job that made it
 * only: the first start of a run queues a microtask that sets the depth back to 0. Code that runs
 * after a throwing body (in the same job, and in the microtasks that were queued before) still
 * counts as module code, which is the window of a missing end (writes to start-up state are
 * allowed there, too). A top-level `await` ends the run before it and starts a new one after it
 * (`moduleResume(await moduleWait(promise))`), so that the time spent waiting is not module time.
 * Both return their argument, and are compatible with code that was compiled with none.
 */
export function moduleStart<T>(value?: T): T {
  if (moduleDepth++ === 0) queueMicrotask(endRun);
  return value as T;
}

const endRun = () => {
  moduleDepth = 0;
};

export function moduleEnd<T>(value?: T): T {
  if (moduleDepth > 0) moduleDepth--;
  return value as T;
}

/** How a wait ended: `moduleWait` never rejects, so that `moduleResume` runs also after a rejection. */
export type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };

/**
 * The operand of a top-level `await` in a module body: ends the run, and gives a promise that
 * never rejects. Used as `moduleResume(await moduleWait(x))`.
 */
export function moduleWait<T>(value: T | PromiseLike<T>): Promise<Settled<Awaited<T>>> {
  moduleEnd();
  return Promise.resolve(value).then(
    (v) => ({ ok: true as const, value: v as Awaited<T> }),
    (error: unknown) => ({ ok: false as const, error }),
  );
}

/**
 * What the `await` of `moduleWait` gave: starts a run again, in the job that resumes the body (not in
 * a callback, where other microtasks would run in between), and returns the value, or throws the
 * error of a rejection: in module code, so a `catch` of the body is module code too.
 */
export function moduleResume<T>(settled: Settled<T>): T {
  moduleStart();
  if (!settled.ok) throw settled.error;
  return settled.value;
}

/**
 * Runs `make` as a module body runs, for state of a module that is made late: a member of a family (`keyed`) is
 * first asked for while a component renders. It cannot end without its end, so no microtask has to end it.
 */
export function asModule<T>(make: () => T): T {
  moduleDepth++;
  try {
    return make();
  } finally {
    moduleEnd();
  }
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
  // State made by a module body is module state, whenever the body first runs.
  const module = moduleDepth > 0;
  if (SERVER && (module || !rendering())) shared.add(state);
  if (DEV && (module || (depth === 0 && !alsoRendering()))) outside.add(state);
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
  // Not in a module body: it runs once per process, and may write to its own state and to the state of start-up.
  if (SERVER && shared.has(state) && rendering() && moduleDepth === 0) {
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
