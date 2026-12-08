'use client';

import { useSearchParam } from '@re-runes/react/next/navigation';

// Kept in the URL through the App Router, so the server renders the same values.
export function Filters() {
  const page = useSearchParam('page', { default: 1, parse: Number, history: 'push' });
  const sort = useSearchParam('sort', { default: 'name' });
  return (
    <section>
      <p data-testid="page">page {page.current}</p>
      <p data-testid="sort">sort {sort.current}</p>
      <button onClick={() => page.set(page.current + 1)}>Next page</button>
      <button onClick={() => sort.set(sort.current === 'name' ? 'date' : 'name')}>Toggle sort</button>
    </section>
  );
}
