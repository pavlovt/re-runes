import { saved } from '@/stores/server.rune';
import { save } from './actions';
import { Sender } from './sender';

// The action is passed down rather than imported by the Client Component. With
// webpack, Next gives an action that a Client Component imports its own copy of
// every module, so this page would not see what it changed.
export const dynamic = 'force-dynamic';

export default function Page() {
  return (
    <main>
      <h1>Server Actions</h1>
      <p data-testid="saved">The server has: {saved.items.join(', ') || 'nothing'}</p>
      <Sender save={save} />
    </main>
  );
}
