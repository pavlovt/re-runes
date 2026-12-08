// A route handler is not rendering, so it can change module state.
import { record, visitors } from '@/stores/server.rune';

export function POST() {
  record('route');
  return Response.json({ count: visitors.names.length });
}
