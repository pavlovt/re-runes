import { useFactory } from '@re-runes/react';
import { SearchBox } from './search-box.rune';

export function SearchPage() {
  const search = useFactory(() => new SearchBox());
  return (
    <>
      <input aria-label="Search" value={search.text} onChange={(event) => search.type(event.target.value)} />
      <ul aria-busy={search.pending}>
        {search.results.current?.map((title) => (
          <li key={title}>{title}</li>
        ))}
      </ul>
    </>
  );
}
