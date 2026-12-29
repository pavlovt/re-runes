import { route, todos } from './resource-follow.rune';

function First() {
  return <p>{todos.current ?? 'loading'}</p>;
}

/** Another component that shows the same resource. */
function Second() {
  return <b>{todos.current ?? 'loading'}</b>;
}

export function App() {
  if (route.path !== '/todos') return <p>home</p>;
  return route.second ? <Second /> : <First />;
}
