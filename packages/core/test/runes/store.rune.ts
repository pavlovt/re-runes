// One rune file, which the tests of React, Vue and Angular (`runes-file.test`) compile with their own compiler.
import { $derived, $effect, $state, batch, untrack } from '@re-runes/core/runes';
import { ReactiveMap, resource, resourceGroup, type Resource } from '@re-runes/core/runes/reactivity';
import { innerWidth } from '@re-runes/core/runes/reactivity/window';

export const visitor = resourceGroup('visitor');
export const asked: string[] = [];

export const route = $state({ path: '/' });

export class Cart {
  lines = $state<{ id: string; count: number }[]>([]);
  open = $state(false);
  total = $derived(this.lines.reduce((sum, line) => sum + line.count, 0));
  notes = $state(new ReactiveMap<string, string>());
  saved: Resource<string[], string[] | undefined, never> = $state.raw(
    resource(
      async () => {
        asked.push('saved');
        return ['asked'];
      },
      { when: () => route.path === '/saved', staleTime: Infinity, groups: [visitor] },
    ),
  );

  add(id: string) {
    const line = this.lines.find((line) => line.id === id);
    if (line) line.count++;
    else this.lines.push({ id, count: 1 });
  }

  get wide(): boolean {
    return (innerWidth.current ?? 0) > 100;
  }
}

export const cart = new Cart();

/** What a page shows of it. */
export const shown = () =>
  `${cart.total} ${cart.notes.get('shirt') ?? '-'} ${cart.open ? 'open' : 'closed'} ${cart.wide} ${cart.saved.current?.join() ?? 'none'}`;

export const logged: number[] = [];
export const stopLog = $effect.root(() => {
  $effect(() => void logged.push(cart.total));
});

export function twice(id: string) {
  batch(() => {
    cart.add(id);
    cart.add(id);
  });
  return untrack(() => cart.total);
}
