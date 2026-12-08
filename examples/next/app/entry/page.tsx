// Server-rendered empty; the note of the history entry follows after hydration.
import { Note } from '@/components/Note';

export default function Page() {
  return (
    <main>
      <h1>Entry</h1>
      <Note />
    </main>
  );
}
