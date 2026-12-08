// Server-rendered with the fallbacks, then the browser's values after hydration.
import { Browser } from '@/components/Browser';

export default function Page() {
  return (
    <main>
      <h1>Browser</h1>
      <Browser />
    </main>
  );
}
