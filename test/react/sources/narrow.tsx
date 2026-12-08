// Components that read different keys of the same shared state.
import { app, board, list } from './narrow-store.rune';

export function UserName() {
  return <p data-testid="user">{app.user?.name ?? 'nobody'}</p>;
}

export function Theme() {
  return <p data-testid="theme">{app.theme}</p>;
}

// Writes `items` in a handler, which is not a read in render.
export function AddItem() {
  return <button onClick={() => app.items.push('x')}>add in {app.theme}</button>;
}

export function Destructured() {
  const { theme } = app;
  return <p data-testid="destructured">{theme}</p>;
}

function Show({ value }: { value: object }) {
  return <p data-testid="whole">{JSON.stringify(value)}</p>;
}

// Passes the whole object on.
export function Whole() {
  return <Show value={app} />;
}

export function Computed({ name }: { name: 'theme' | 'items' }) {
  return <p data-testid="computed">{String(app[name])}</p>;
}

export function Count() {
  return <p data-testid="count">{app.count}</p>;
}

export function Rename() {
  return <button onClick={() => app.rename('grace')}>rename {app.theme}</button>;
}

export function BoardTitle() {
  return <button onClick={() => board.add('card')}>{board.title}</button>;
}

export function BoardCount() {
  return <p data-testid="board-count">{board.count}</p>;
}

export function BoardCardCount() {
  return <p data-testid="board-cards">{board.cardCount}</p>;
}

export function ListLength() {
  return <p data-testid="list">{list.length}</p>;
}
