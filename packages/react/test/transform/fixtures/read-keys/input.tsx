// Which keys of shared state each component reads while rendering. With none
// listed, the component follows all of it.
import { useState } from 'react';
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

// Keys: computed from what the component is given, or has before its first return.
export function Computed({ key, row }: { key: 'a' | 'b'; row?: { id: string } }) {
  const [tab] = useState('x');
  return (
    <p>
      {app[key]} {row && app[row.id]} {app[`tab-${tab}`]}
    </p>
  );
}

// What a map is asked for. `get` and `has` are all that is read of it.
export function Asked({ id }: { id: string }) {
  return <p>{app.has(id) ? app.get(id as never)!.name : app.get('none')}</p>;
}

// All of a map: one call has a key that is not known in time.
export function AskedInLoop({ ids }: { ids: string[] }) {
  return <p>{app.get('a') + ids.map((id) => app.get(id)).join()}</p>;
}

// All of it: a key of a loop, of other state, of a ref, or one that comes after a return.
export function InLoop({ ids }: { ids: string[] }) {
  return <p>{ids.map((id) => app[id])}</p>;
}
export function OfState() {
  return <p>{app[app.selected]}</p>;
}
export function OfRef({ box }: { box: { current: string } }) {
  $effect(() => console.log(app[box.current]));
  return <p>box</p>;
}
export function AfterReturn({ id }: { id: string | null }) {
  if (!id) return null;
  const key = id.trim();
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
