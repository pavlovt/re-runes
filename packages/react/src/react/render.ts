// Render mode detection via passive read-only inspection of React's internal
// hook dispatcher, falling back to a `withRunes` call-depth stack if absent.

import * as ReactNs from 'react';
import {
  inModule,
  registerCopy,
  setHydratingCheck,
  setRenderCheck,
  setWriteRenderCheck,
} from '@re-runes/core';

// Put in by tsup (tsup.config.ts); not there in the sources that the tests run.
declare const __RE_RUNES_VERSION__: string | undefined;
declare const __RE_RUNES_FORMAT__: string | undefined;
declare const process: { env: { NODE_ENV?: string } };

interface DispatcherShape {
  useState?: unknown;
  useEffect?: unknown;
  useInsertionEffect?: unknown;
}

interface ReactInternalsShape {
  H?: DispatcherShape | null;
  /** The transition whose `startTransition` is running. */
  T?: object | null;
}

const INTERNALS_KEY = '__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE';

function readInternals(): ReactInternalsShape | undefined {
  try {
    const ns = ReactNs as Record<string, unknown>;
    if (INTERNALS_KEY in ns) {
      const direct = ns[INTERNALS_KEY];
      if (direct && typeof direct === 'object') return direct as ReactInternalsShape;
    }
    const def = 'default' in ns ? ns.default : undefined;
    if (def && typeof def === 'object' && INTERNALS_KEY in def) {
      const nested = (def as Record<string, unknown>)[INTERNALS_KEY];
      if (nested && typeof nested === 'object') return nested as ReactInternalsShape;
    }
  } catch {
    // Missing or unreadable internals: fall back to the withRunes stack.
  }
  return undefined;
}

const internals = readInternals();

const hasDispatcherSlot = internals !== undefined && internals !== null && 'H' in internals;
const idleDispatchers = new WeakSet<object>();

let renderDepth = 0;
let outsideDepth = 0;

/** Records an idle dispatcher observed outside render (e.g. during commit). */
export function observeIdleDispatcher(): void {
  const h = hasDispatcherSlot ? internals.H : null;
  if (h && typeof h === 'object') idleDispatchers.add(h);
}

/** True only while React is actively executing a component render. */
function activeRenderDispatcher(): boolean {
  const h = internals?.H;
  if (!h || typeof h !== 'object') return false;
  if (idleDispatchers.has(h)) return false;
  // In React 19 (client & server, DEV & PROD), ContextOnlyDispatcher uses the
  // same throwInvalidHookError function for all hooks, while active render
  // dispatchers distinguish useState and useEffect.
  return h.useState !== h.useEffect;
}

/** True while react-dom/server is executing hooks (`useInsertionEffect === useEffect === noop`). */
export function isServerRenderDispatcher(): boolean {
  const h = hasDispatcherSlot ? internals.H : null;
  if (!h || typeof h !== 'object') return false;
  return h.useState !== h.useEffect && h.useInsertionEffect === h.useEffect;
}

export function isRendering(): boolean {
  // The body of a module that makes state is not part of a render, whenever it first runs.
  if (outsideDepth > 0 || inModule()) return false;
  return hasDispatcherSlot ? activeRenderDispatcher() : renderDepth > 0;
}

/**
 * Whether an update may have the priority that React gives to `setState` here. Not where that
 * would show state late: in `startTransition`, and in our own `$effect`, which no unfinished render sees.
 */
export function maySetState(): boolean {
  return outsideDepth === 0 && !!internals && internals.T === null && !isRendering();
}

/** Runs `fn` as ordinary code although a component is rendering. */
export function outsideRender<T>(fn: () => T): T {
  outsideDepth++;
  try {
    return fn();
  } finally {
    outsideDepth--;
  }
}

/** Balances the fallback render-depth stack around `withRunes` execution. */
export function withFallbackRender<T>(fn: () => T): T {
  renderDepth++;
  try {
    return fn();
  } finally {
    renderDepth--;
  }
}

setRenderCheck(isRendering);
setWriteRenderCheck(isRendering);
setHydratingCheck((hydrating) => isRendering() && (hydrating || isServerRenderDispatcher()));

// Two copies of this module would each set the checks above, the second over the first.
if (process.env.NODE_ENV !== 'production') {
  registerCopy(
    '@re-runes/react',
    typeof __RE_RUNES_VERSION__ === 'string' ? __RE_RUNES_VERSION__ : undefined,
    typeof __RE_RUNES_FORMAT__ === 'string' ? __RE_RUNES_FORMAT__ : undefined,
  );
}
