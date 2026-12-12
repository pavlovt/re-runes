import { useSearchParam } from '@re-runes/react/next/navigation';
import { page, sort } from './search-store.rune';

export function Pager() {
  return (
    <div>
      <p data-testid="page">page {page.current}</p>
      <button onClick={() => (page.current = page.current + 1)}>next</button>
    </div>
  );
}

export function Sort() {
  return <p data-testid="sort">sort {sort.current}</p>;
}

// The Next.js hook.
export function Filter() {
  const filter = useSearchParam('filter', { default: 'all' });
  const size = useSearchParam('size', { default: 10, parse: Number, history: 'push' });
  return (
    <div>
      <p data-testid="filter">{filter.current}</p>
      <p data-testid="size">{size.current}</p>
      <button onClick={() => filter.set('done')}>done</button>
      <button onClick={() => size.set(size.current + 10)}>more</button>
    </div>
  );
}
