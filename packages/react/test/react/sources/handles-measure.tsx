import { memo } from 'react';
import { cart } from './handles-measure-store.rune';

export const counts = {
  cartView: 0,
  memoItems: 0,
  plainItems: 0,
  summarize: 0,
  summarizeObj: 0,
  memoSummary: 0,
};

export function resetCounts(): void {
  counts.cartView = 0;
  counts.memoItems = 0;
  counts.plainItems = 0;
  counts.summarize = 0;
  counts.summarizeObj = 0;
  counts.memoSummary = 0;
}

function summarize(items: readonly { id: number; price: number }[]): number {
  counts.summarize++;
  let total = 0;
  for (let i = 0; i < items.length; i++) total += items[i]!.price;
  return total;
}

function summarizeObj(items: readonly { id: number; price: number }[]) {
  counts.summarizeObj++;
  let total = 0;
  for (let i = 0; i < items.length; i++) total += items[i]!.price;
  return { len: items.length, total };
}

export const MemoSummary = memo(function MemoSummary({
  summary,
}: {
  summary: { len: number; total: number };
}) {
  counts.memoSummary++;
  return <span data-testid="memo-summary">{summary.total}</span>;
});

export const MemoItems = memo(function MemoItems({
  items,
}: {
  items: readonly { id: number; price: number }[];
}) {
  counts.memoItems++;
  return <span data-testid="memo">{items.length}</span>;
});

export function PlainItems({ items }: { items: readonly { id: number; price: number }[] }) {
  counts.plainItems++;
  return <span data-testid="plain">{items.length}</span>;
}

export function DiscountView() {
  return <span data-testid="discount">{cart.discount}</span>;
}

export function CartView({ tick }: { tick: number }) {
  counts.cartView++;
  const items = cart.items;
  const total = summarize(items);
  return (
    <div>
      <span data-testid="tick">{tick}</span>
      <span data-testid="total">{total}</span>
      <MemoItems items={items} />
      <PlainItems items={items} />
    </div>
  );
}

export function CartDerivedObj({ tick }: { tick: number }) {
  const items = cart.items;
  const summary = summarizeObj(items);
  return (
    <div>
      <span data-testid="tick-obj">{tick}</span>
      <MemoSummary summary={summary} />
    </div>
  );
}
