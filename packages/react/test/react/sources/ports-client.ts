import { useLayoutEffect, useMemo } from 'react';

export interface Client {
  known(url: string): string;
}

/** As the hook of a library that keeps what it made for its client, and asks it more often when `times` says so. */
export function useClientOf(client: Client, url: string, times: number, made: Client[]) {
  'use no memo';
  let known = '';
  for (let i = 0; i < times; i++) known = client.known(url);
  useLayoutEffect(() => void made.push(client), [client, made]);
  return known;
}

/** What a library keeps for each client and address: a promise that it throws until the answer is there, but for `a`. */
export type Kept = Map<Client, Map<string, { done: boolean; promise: Promise<void> }>>;

export function useThrown(client: Client, url: string, kept: Kept, made: string[]) {
  'use no memo';
  const known = client.known(url);
  // The address whose answer is there from the start.
  if (url === 'a') return known;
  let urls = kept.get(client);
  if (!urls) kept.set(client, (urls = new Map()));
  let entry = urls.get(url);
  if (!entry) {
    // One that gets another client on each retry would go on for ever.
    if (made.push(url) > 12) throw new Error('asked again and again');
    const own = { done: false, promise: Promise.resolve().then(() => void (own.done = true)) };
    urls.set(url, (entry = own));
  }
  if (!entry.done) throw entry.promise;
  return known;
}

/** What a library makes once for each client and address. */
export function useMadeFor(client: Client, url: string, made: string[]) {
  'use no memo';
  return useMemo(() => {
    made.push(url);
    return { url, known: () => client.known(url) };
  }, [client, url, made]).known();
}

/** The same where the client is asked only when it is made. */
export function useAskedOnce(client: Client, url: string, made: string[]) {
  'use no memo';
  return useMemo(() => {
    made.push(url);
    return client.known(url);
  }, [client, url, made]);
}
