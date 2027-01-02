// Components that are given the same function, or object with methods, as others that mount at the same time.
import { useFactory } from '@re-runes/react';
import { Suspense, type ReactNode } from 'react';
import type { Client, Kept } from './ports-client';
import { useThrown } from './ports-client';
import { api, can, Doc, docSize, lib } from './shared-client.rune';

function useLabel(key: string) {
  return can(key);
}
function useLabelOf(key: string) {
  return api.known(key);
}
function useLater(key: string) {
  const own = can(key);
  return () => `${own} ${can(key)}`;
}

export function WithHook({ a, b }: { a: string; b: string }) {
  const label = useLabel(a);
  const own = can(b);
  return <p>{`${label} ${own}`}</p>;
}

export function WithHookOfObject({ a, b }: { a: string; b: string }) {
  const label = useLabelOf(a);
  const own = api.known(b);
  return <p>{`${label} ${own}`}</p>;
}

/** Two calls of one hook, whose functions run after both have returned. */
export function TwoLater({ a, b }: { a: string; b: string }) {
  const first = useLater(a);
  const second = useLater(b);
  return <p>{`${first()} ${second()}`}</p>;
}

export function GivesRender({ a, b }: { a: string; b: string }) {
  return <TakesRender render={() => can(a)} b={b} />;
}
function TakesRender({ render, b }: { render: () => string; b: string }) {
  return <p>{`${render()} ${can(b)}`}</p>;
}

/** The same where the two are one component. */
export function Nested({ a, b, render }: { a: string; b: string; render?: () => string }) {
  const own = can(b);
  if (render) return <p>{`${render()} ${own}`}</p>;
  return <Nested a={a} b={b} render={() => can(a)} />;
}

/** Gives a client that it does not ask itself. */
export function GivesFamily({ id }: { id: string }) {
  return <CallsGiven of={lib} id={id} />;
}
function CallsGiven({ of, id }: { of: typeof lib; id: string }) {
  'use no memo';
  return <p>{of.famOf().of(id).current ?? 'loading'}</p>;
}

/** Asks its client only when it has an id, and keeps the answer for the client, as a library would. */
function useAnswer(client: Client, id: string | null, cache: WeakMap<Client, Map<string, string>>) {
  'use no memo';
  if (id === null) return 'off';
  let answers = cache.get(client);
  if (!answers) cache.set(client, (answers = new Map()));
  if (!answers.has(id)) answers.set(id, `answer for ${client.known(id)}`);
  return answers.get(id)!;
}
export function Query({ id, cache }: { id: string | null; cache: WeakMap<Client, Map<string, string>> }) {
  return <p>{useAnswer(api, id, cache)}</p>;
}

export function LocalDoc({ make }: { make: () => { bytes: Uint8Array } }) {
  const doc = useFactory(() => new Doc(make()));
  return <p>{docSize(doc)}</p>;
}

function Row({ url, kept, made }: { url: string; kept: Kept; made: string[] }) {
  return <p>{useThrown(api, url, kept, made)}</p>;
}
export function Rows({ urls, kept, made }: { urls: string[]; kept: Kept; made: string[] }): ReactNode {
  return urls.map((url) => (
    <Suspense key={url} fallback={<i />}>
      <Row url={url} kept={kept} made={made} />
    </Suspense>
  ));
}
