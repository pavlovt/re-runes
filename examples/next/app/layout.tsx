import Link from 'next/link';
import type { ReactNode } from 'react';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav>
          <Link href="/">Home</Link> <Link href="/effects">Effects</Link>{' '}
          <Link href="/classes">Classes</Link>{' '}
          <Link href="/server">Server</Link> <Link href="/actions">Actions</Link>{' '}
          <Link href="/browser">Browser</Link> <Link href="/persisted">Persisted</Link> <Link href="/search">Search</Link> <Link href="/entry">Entry</Link>
        </nav>
        {children}
      </body>
    </html>
  );
}
