'use client';

// The same mistake in a Client Component, which the server renders too.
import { visitors } from '@/stores/server.rune';

export function ClientWriter({ name }: { name: string }) {
  visitors.names.push(name);
  return <p>{name}</p>;
}
