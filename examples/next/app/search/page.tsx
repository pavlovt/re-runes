// A Server Component reads the search parameters, and the Client Component below
// follows the same ones, so both render the same page.
import { Filters } from '@/components/Filters';

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { page } = await searchParams;
  return (
    <main>
      <h1>Search</h1>
      <p data-testid="server">server page {page ?? '1'}</p>
      <Filters />
    </main>
  );
}
