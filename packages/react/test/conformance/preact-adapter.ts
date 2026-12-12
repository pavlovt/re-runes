// Preact's `.value` API over our graph, so its tests run with unchanged bodies.
import { Computed, Signal as CoreSignal, computed as coreComputed, signal as coreSignal } from '../../src/core/graph';

export { batch, effect, untrack as untracked } from '../../src/core/graph';

export class Signal<T = any> {
  constructor(readonly source: CoreSignal<T> | Computed<T>) {}
  get value(): T {
    return this.source.get();
  }
  set value(next: T) {
    (this.source as CoreSignal<T>).set(next);
  }
  peek(): T {
    return this.source.peek();
  }
}

export type ReadonlySignal<T = any> = Signal<T>;

export function signal<T = any>(value?: T): Signal<T> {
  return new Signal(coreSignal(value as T));
}

class ComputedSignal<T> extends Signal<T> {
  // No setter, so writing to a computed throws as it does in Preact.
  override get value(): T {
    return this.source.get();
  }
}

export function computed<T = any>(fn: () => T): Signal<T> {
  return new ComputedSignal(coreComputed(fn));
}
