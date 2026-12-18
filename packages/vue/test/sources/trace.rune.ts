import { $effect, $inspect, $state } from '@re-runes/vue';

export const store = $state({ n: 0, label: 'a', items: [] as string[] });

export function start(): () => void {
  return $effect.root(() => {
    $effect(() => {
      $inspect.trace('counter');
      void store.n;
      void store.label;
    });
    $effect(() => {
      $inspect.trace();
      void store.n;
    });
  });
}

export function startList(): () => void {
  return $effect.root(() => {
    $effect(() => {
      $inspect.trace('list');
      void store.items.length;
    });
  });
}
