import { cart, totals } from '@/stores';

export function GET() {
  return Response.json({ count: totals.count, items: cart.items });
}
