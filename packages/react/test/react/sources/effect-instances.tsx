// Effects that use an instance, or what a factory made, that the component got while rendering.
import { $derived, $effect, $state, useFactory } from '@re-runes/react';
import { addFilter, addItem, createCounter, createList, log, shop, type Search, useShop } from './effect-instances.rune';

/** The method reads no state, so nothing runs this again. */
export function Opens() {
  const { search } = shop;
  $effect(() => search.open());
  return <p data-testid="hits">{search.hits}</p>;
}

export function OpensBeforePaint() {
  const store = useShop();
  $effect.pre(() => store.search.open());
  return <p data-testid="hits">{store.search.hits}</p>;
}

/** The method reads `text`. */
export function Labels() {
  const store = useShop();
  const search = store.current;
  $effect(() => void log.push(search.label()));
  return <p data-testid="hits">{search.hits}</p>;
}

function Row({ search, options }: { search: Search; options?: { limit: number } }) {
  $effect(() => void log.push(`${search.label()} ${options?.limit}`));
  return <p data-testid="hits">{search.hits}</p>;
}

/** The instance goes on as a prop. */
export function Parent() {
  let limit = $state(1);
  return (
    <>
      <button data-testid="limit" onClick={() => limit++} />
      <Row search={shop.search} options={{ limit }} />
    </>
  );
}

/** Inside an object that the component builds. */
export function Built() {
  const { search } = shop;
  const options = { search };
  $effect(() => void log.push(options.search.label()));
  return <p data-testid="hits">{search.hits}</p>;
}

/** What `$derived` makes of a method is another `$derived` after each change of the instance. */
export function Assigned() {
  const { search } = shop;
  let draft = $derived(search.label());
  $effect(() => void log.push(draft));
  return (
    <p data-testid="hits" onClick={() => (draft = 'mine')}>
      {search.hits}
    </p>
  );
}

export function Counter() {
  const counter = useFactory(createCounter);
  $effect(() => counter.start());
  $effect(() => void log.push(counter.read()));
  return (
    <>
      <button data-testid="add" onClick={() => counter.add()} />
      <button data-testid="other" onClick={() => counter.addOther()}>
        {counter.count} {counter.other}
      </button>
    </>
  );
}

export function List() {
  const list = useFactory(createList);
  $effect(() => {
    const { items } = list;
    log.push(`items ${items.length}`);
  });
  return (
    <>
      <button data-testid="add" onClick={() => addItem(list)} />
      <button data-testid="other" onClick={() => addFilter(list)}>
        {list.items.length} {list.filter}
      </button>
    </>
  );
}
