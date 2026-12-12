import Link from 'next/link';
import type { ReactNode } from 'react';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {/* No prefetch: in production it fetches the other pages in the background, and those requests fail when a test goes offline. */}
        <nav>
          <Link prefetch={false} href="/">Home</Link> <Link prefetch={false} href="/effects">Effects</Link>{' '}
          <Link prefetch={false} href="/classes">Classes</Link>{' '}
          <Link prefetch={false} href="/server">Server</Link> <Link prefetch={false} href="/actions">Actions</Link>{' '}
          <Link prefetch={false} href="/browser">Browser</Link> <Link prefetch={false} href="/persisted">Persisted</Link> <Link prefetch={false} href="/search">Search</Link> <Link prefetch={false} href="/entry">Entry</Link>
        </nav>
        {children}
      </body>
    </html>
  );
}
