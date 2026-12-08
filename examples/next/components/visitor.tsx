'use client';

import { useVisitor } from '@/stores/visitor.rune';

export function Visitor() {
  const visitor = useVisitor();
  return (
    <button onClick={() => visitor.click()}>
      {visitor.name} clicked {visitor.clicks}
    </button>
  );
}
