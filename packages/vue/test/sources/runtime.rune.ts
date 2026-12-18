import { $state, $derived, $effect, $inspect, getAbortSignal, untrack } from '@re-runes/vue';

export function effects(log: string[]) {
  return $effect.root(() => {
    let n = $state(0);
    let other = $state(0);
    const twice = $derived(n * 2);
    const w = $derived(n + 1);
    $effect(() => {
      log.push(`post ${twice}`);
      return () => log.push('cleanup');
    });
    $effect.pre(() => {
      log.push(`pre ${n}`);
    });
    $effect(() => {
      log.push(`untracked ${untrack(() => other)} ${n}`);
    });
    $effect(() => {
      const signal = getAbortSignal();
      n;
      signal.addEventListener('abort', () => log.push('abort'));
    });
    Object.assign(globalThis, {
      __bump: () => n++,
      __other: () => other++,
      __assign: () => ((n = 5), w),
    });
  });
}

export function writable() {
  let n = $state(1);
  let d = $derived(n * 10);
  const read = () => d;
  const set = (v: number) => (d = v);
  const bump = () => n++;
  return { read, set, bump };
}

export function snap() {
  const o = $state({ a: [1, { b: 2 }], when: new Date(0) });
  return { live: o, copy: $state.snapshot(o) };
}

export function inspected(calls: unknown[][]) {
  let n = $state(1);
  const o = $state({ deep: { x: 1 } });
  $inspect(n, o).with((type, ...values) => calls.push([type, ...values]));
  return {
    bump: () => n++,
    deep: () => o.deep.x++,
  };
}

export function whereTracking() {
  let n = $state(1);
  const seen: Record<string, boolean> = { setup: $effect.tracking() };
  const d = $derived.by(() => {
    seen.derived = $effect.tracking();
    seen.untracked = untrack(() => $effect.tracking());
    return n;
  });
  const stop = $effect.root(() => {
    $effect(() => {
      seen.effect = $effect.tracking();
      n;
    });
  });
  return { seen, read: () => d, stop };
}
