// Which keys of shared state each component reads while rendering. With none
// listed, the component follows all of it.
import { $effect } from '@re-runes/react';
import { app, save } from './app.rune';

// Keys: property reads, also optional and with a literal key, and destructuring.
export function Reads() {
  const { theme, 'user-id': id } = app;
  return (
    <p>
      {app.user?.name} {app['title']} {app[0]} {theme} {id}
    </p>
  );
}

// Reads in an event handler do not count: here none are read while rendering.
export function OnlyHandlers() {
  return <button onClick={() => app.items.push('x')} onKeyDown={() => save(app)} />;
}

// Also in a function that only event handlers name, and a write there is no mutation in a render.
export function NamedHandler() {
  const { theme } = app;
  const click = () => {
    app.count++;
    app.theme = 'dark';
    delete app.user;
  };
  return <button onClick={click}>{theme}</button>;
}

// In a function that rendering calls, they do; in an effect too.
export function Callbacks({ ids }: { ids: number[] }) {
  $effect(() => console.log(app.count));
  return <ul>{ids.map((id) => <li key={id}>{app.labels}</li>)}</ul>;
}

// All of it: a key that is not written out.
export function Computed({ key }: { key: 'a' | 'b' }) {
  return <p>{app[key]}</p>;
}

// All of it: passed on.
export function Passed() {
  return <Child value={app} />;
}

// All of it: given to a function while rendering.
export function Given() {
  return <p>{Object.keys(app).length}</p>;
}

// All of it: spread, also in JSX.
export function Spread() {
  const copy = { ...app };
  return <Child {...app} value={copy} />;
}

// All of it: the rest of a destructuring.
export function Rest() {
  const { theme, ...others } = app;
  return <Child value={others} label={theme} />;
}

// All of it: iterated.
export function Loop() {
  const keys: string[] = [];
  for (const key in app) keys.push(key);
  return <p>{keys.join()}</p>;
}

// All of it: a custom hook that returns it.
export function useApp() {
  return app;
}

function Child(props: { value: object; label?: string }) {
  return <p>{JSON.stringify(props)}</p>;
}
