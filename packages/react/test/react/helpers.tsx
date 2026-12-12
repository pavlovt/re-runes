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
