// State that belongs to one request, in Server and Client Components.
import { Visitor } from '@/components/visitor';
import { VisitorProvider } from '@/stores/visitor.rune';
import { getVisits } from '@/stores/visits.rune';

function Visits() {
  return <p data-testid="visits">visits: {getVisits().join(',')}</p>;
}

export default async function Page({ searchParams }: { searchParams: Promise<{ name?: string }> }) {
  const { name = 'nobody' } = await searchParams;
  getVisits().push(name);
  return (
    <main>
      <h1>Request</h1>
      <Visits />
      <VisitorProvider initial={name}>
        <Visitor />
        <Visitor />
      </VisitorProvider>
    </main>
  );
}
