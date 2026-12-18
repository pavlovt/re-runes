import { $effect, $state } from '@re-runes/vue';

// State made when the module loads: shared by every request on a server.
export const visits = $state({ count: 0, list: [] as string[], nested: { n: 0 } });
export const store = $state({ lookup: new Map<string, number>() });
let n = $state(0);
export const bump = () => n++;
export const read = () => n;

// State made while a request renders belongs to it.
export function makeLocal() {
  const local = $state({ count: 0 });
  let plain = $state(1);
  return { local, bumpPlain: () => plain++ };
}

export function withEffect(log: string[]) {
  const n = $state({ n: 1 });
  $effect(() => {
    log.push(`effect ${n.n}`);
  });
}
