// Server Components that change module state while rendering: a mistake.
import { record, visitors } from '@/stores/server.rune';

export function SyncWriter({ name }: { name: string }) {
  visitors.names.push(name);
  return <p>{name}</p>;
}

export async function AsyncWriter({ name }: { name: string }) {
  await new Promise((resolve) => setTimeout(resolve, 10));
  record(name);
  return <p>{name}</p>;
}
