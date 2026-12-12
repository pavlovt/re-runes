import { lists, settings } from './nested-store.rune';

export function Lists() {
  return <p data-testid="lists">{lists.map((list) => list.n).join(',')}</p>;
}

export function Theme() {
  return (
    <p data-testid="theme">
      {settings.name} {settings.theme.dark ? 'dark' : 'light'}
    </p>
  );
}
