'use client';

import { useRouter } from 'next/navigation';
import { $effect, $state, useFactory } from '@re-runes/react';
import { Tally } from '@/stores/server.rune';
import { echo } from './actions';

export function Sender({ save }: { save: (item: string) => Promise<void> }) {
  const router = useRouter();
  const tally = useFactory(() => new Tally());
  const basket = $state({ items: ['kiwi'] });
  let received = $state('');
  // The buttons work once the page is hydrated.
  let ready = $state(false);
  $effect(() => {
    ready = true;
  });

  return (
    <>
      <button
        disabled={!ready}
        onClick={async () => {
          // Send snapshots: plain copies, which an action can receive.
          received = await echo({
            tally: $state.snapshot(tally),
            basket: $state.snapshot(basket),
          });
        }}
      >
        Send
      </button>
      <p data-testid="received">{received}</p>
      <button
        disabled={!ready}
        onClick={async () => {
          await save('melon');
          router.refresh();
        }}
      >
        Save
      </button>
    </>
  );
}
