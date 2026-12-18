import { item } from './resource-store.rune';

export function Item() {
  if (item.loading && !item.current) return <p data-testid="item">loading</p>;
  return <p data-testid="item">{item.current}</p>;
}
