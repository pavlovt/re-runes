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

// Two parameters changed in one handler, and one changed from two components.
export function Both() {
  const a = useSearchParam('a');
  const b = useSearchParam('b', { history: 'push' });
  return (
    <div>
      <p data-testid="both">
        {a.current}|{b.current}
      </p>
      <button
        onClick={() => {
          a.set('1');
          b.set('2');
        }}
      >
        both
      </button>
      <button onClick={() => a.set(a.current)}>same</button>
      <button onClick={() => a.set('x')}>x</button>
    </div>
  );
}

export function Other() {
  const c = useSearchParam('c');
  return <button onClick={() => c.set('3')}>c</button>;
}
