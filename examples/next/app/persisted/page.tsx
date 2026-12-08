// Server-rendered with the initial values, then what is stored after hydration.
import { Prefs } from '@/components/Prefs';

export default function Page() {
  return (
    <main>
      <h1>Persisted</h1>
      <Prefs />
    </main>
  );
}
