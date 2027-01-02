import { $state } from '@re-runes/react';
import { pages, resource } from '@re-runes/react/reactivity';

export const filter = $state({ of: 'a', fails: false });

const wait = () => new Promise((resolve) => setTimeout(resolve, 5));

export const orders = resource(
  () => filter.of,
  async (of) => {
    await wait();
    return `orders of ${of}`;
  },
  { keepPrevious: true },
);

export const feed = pages(
  async ({ cursor = 1 }: { cursor: number | undefined }) => {
    await wait();
    if (filter.fails) throw new Error('no page');
    return cursor;
  },
  { next: (last) => last + 1 },
);
