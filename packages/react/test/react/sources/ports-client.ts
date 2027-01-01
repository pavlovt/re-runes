import { useLayoutEffect } from 'react';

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
