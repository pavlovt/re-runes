import { useFactory } from '@re-runes/react';
import { resource, type Resource, type ResourceDehydrated } from '@re-runes/react/reactivity';

export const counter = { fetches: 0 };

/** What a loader does: a resource of one request. */
export const makeTodos = (hydrate?: ResourceDehydrated<string>): Resource<string> =>
  resource(
    () => 'list',
    (name) => {
      counter.fetches++;
      return Promise.resolve(`data of ${name}`);
    },
    { hydrate },
  );

function Show({ data }: { data: Resource<string> }) {
  return (
    <p data-testid="todo">
      {data.loading ? 'loading' : 'done'}:{data.current}
    </p>
  );
}

/** On the server the loaded resource is given. */
export function TodoServer({ data }: { data: Resource<string> }) {
  return <Show data={data} />;
}

/** On the client the component makes its own, from what the server found. */
export function TodoClient({ hydrate, expose }: { hydrate: ResourceDehydrated<string>; expose: (data: Resource<string>) => void }) {
  const data = useFactory(() => makeTodos(hydrate));
  expose(data);
  return <Show data={data} />;
}
