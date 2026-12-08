'use client';

// A store for each request on the server, and for each page in the browser.
import { $state, createContextStore } from '@re-runes/react';

export const [VisitorProvider, useVisitor] = createContextStore((name: string) => {
  let clicks = $state(0);
  return {
    name,
    get clicks() {
      return clicks;
    },
    click: () => void clicks++,
  };
});
