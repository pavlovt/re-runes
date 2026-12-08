import { page, sort } from '@/stores/filters.rune';

export function Filters() {
  return (
    <section>
      <p data-testid="page">page {page.current}</p>
      <p data-testid="sort">sort {sort.current}</p>
      <button onClick={() => (page.current += 1)}>Next page</button>
      <button onClick={() => (sort.current = sort.current === 'name' ? 'date' : 'name')}>Toggle sort</button>
    </section>
  );
}
