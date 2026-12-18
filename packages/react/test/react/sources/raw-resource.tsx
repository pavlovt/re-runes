import { cat } from './raw-resource.rune';
export function List() {
  const { products } = cat;
  return products.current ? (
    <p data-testid="n">
      {String(products.current.length)}
      <button onClick={() => products.refetch()} />
    </p>
  ) : <p data-testid="n">loading</p>;
}
