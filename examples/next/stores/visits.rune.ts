// State of one request for Server Components: React's cache() makes it once per
// request.
import { $state } from '@re-runes/react';
import { cache } from 'react';

export const getVisits = cache(function visits() {
  const names = $state<string[]>([]);
  return names;
});
