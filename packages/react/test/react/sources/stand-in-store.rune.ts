import { $state } from '@re-runes/react';

let dep = $state(1);
export let getterCalls = 0;

export const holder = {
  get doubled() {
    getterCalls++;
    return dep * 2;
  },
  inc() {
    dep++;
  },
};

let fnState = $state(10);
export let fnGetterCalls = 0;

const rawFnHolder = (() => fnState) as {
  (): number;
  getState: () => number;
  readonly computedProp: number;
};
rawFnHolder.getState = () => fnState;
Object.defineProperty(rawFnHolder, 'computedProp', {
  enumerable: true,
  configurable: true,
  get() {
    fnGetterCalls++;
    return fnState * 10;
  },
});
export const fnHolder = rawFnHolder;

let boxTick = $state(0);
export const box: {
  extra?: string;
  dyn?: number;
  readonly count: number;
  dropExtra(): void;
  addDyn(): void;
  isSelf(): boolean;
  inc(): void;
} = {
  extra: 'present',
  get count() {
    return boxTick;
  },
  dropExtra() {
    delete this.extra;
    boxTick++;
  },
  addDyn() {
    this.dyn = 42;
    boxTick++;
  },
  isSelf() {
    return this === box;
  },
  inc() {
    boxTick++;
  },
};

let strictTick = $state(0);
export const strictBox = {
  value: 'ok',
  get tick() {
    return strictTick;
  },
  bump() {
    if (this !== strictBox) throw new Error('bad this');
    strictTick++;
  },
};

const frozenNested = $state({ n: 0 });
export const frozenHolder = Object.freeze({
  nested: frozenNested,
  inc() {
    this.nested.n++;
  },
  isSelf() {
    return this === frozenHolder;
  },
});

export function resetStandInStore(): void {
  dep = 1;
  getterCalls = 0;
  fnState = 10;
  fnGetterCalls = 0;
  box.extra = 'present';
  delete box.dyn;
  boxTick = 0;
  strictTick = 0;
  frozenHolder.nested.n = 0;
}
