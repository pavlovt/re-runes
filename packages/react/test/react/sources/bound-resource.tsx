import { todos } from './bound-resource.rune';

export function Todos() {
  return <p>{todos.current ? `${todos.current.at} ${todos.current.n}` : 'loading'}</p>;
}
