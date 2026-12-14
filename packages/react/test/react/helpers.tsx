// Not compiled by React Compiler.
import { Component, type ReactNode } from 'react';

export const renders: Record<string, number> = {};

/** A hook, so the compiler never skips the call. */
export function useRenderCount(name: string): void {
  renders[name] = (renders[name] ?? 0) + 1;
}

/** Logs the value a render saw, then keeps the thread busy past React's time slice. */
export function useSlowRender(name: string, value: number, log: string[], during?: () => void): void {
  log.push(`${name}:${value}`);
  during?.();
  const until = performance.now() + 20;
  while (performance.now() < until);
}

/** Logs a render value from a compiled component without tripping React Compiler. */
export function useRenderLog(name: string, value: unknown, log: string[]): void {
  log.push(`${name}:${String(value)}`);
}

/** Schedules a callback in a microtask during render (test helper for time-slicing). */
export function useScheduleMicrotask(fn?: () => void): void {
  if (fn) queueMicrotask(fn);
}

export class ErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Like useSlowRender, but only when asked to; the readers of the hostile matrix share one component per kind. */
export function useMaybeSlow(
  name: string,
  value: unknown,
  slow?: { log: string[]; during?: () => void },
): void {
  if (!slow) return;
  slow.log.push(`${name}:${String(value)}`);
  slow.during?.();
  const until = performance.now() + 20;
  while (performance.now() < until);
}
