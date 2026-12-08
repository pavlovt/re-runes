// Renders a component that wrongly changes module state, when asked to. Such a
// request fails, so that nothing of it reaches another one.
import { visitors } from '@/stores/server.rune';
import { ClientWriter } from './client-writer';
import { AsyncWriter, SyncWriter } from './writers';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ sync?: string; async?: string; client?: string }>;
}) {
  const { sync, async: later, client } = await searchParams;
  return (
    <main>
      <h1>Guard</h1>
      <p data-testid="visitors">{visitors.names.join(', ') || 'nobody'}</p>
      {sync && <SyncWriter name={sync} />}
      {later && <AsyncWriter name={later} />}
      {client && <ClientWriter name={client} />}
    </main>
  );
}
