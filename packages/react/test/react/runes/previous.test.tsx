// M72, D-31: a component that reads only `previous` or `moreError` of a resource updates when it changes.
import { act, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { beforeEach, expect, test } from 'vitest';
import { feed, filter, orders } from '../sources/previous.rune';
import { Dimmed, More, Orders } from '../sources/previous';

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

beforeEach(async () => {
  Object.assign(filter, { of: 'a', fails: false });
  orders.clear();
  feed.clear();
  await settle();
});

test('a list is dimmed while another filter loads, and not for a refetch', async () => {
  const { container } = render(
    <>
      <Dimmed />
      <Orders />
    </>,
  );
  const shows = () => [container.querySelector('p')!.textContent, container.querySelector('ul')!.ariaBusy ?? container.querySelector('ul')!.getAttribute('aria-busy'), container.querySelector('ul')!.textContent];
  await settle();
  expect(shows()).toEqual(['clear', 'false', 'orders of a']);
  act(() => void (filter.of = 'b'));
  expect(shows()).toEqual(['dimmed', 'true', 'orders of a']);
  await settle();
  expect(shows()).toEqual(['clear', 'false', 'orders of b']);
  act(() => void orders.refetch());
  expect(shows()).toEqual(['clear', 'false', 'orders of b']);
  await settle();
});

test('alone, it follows the source as well', async () => {
  const { container } = render(<Dimmed />);
  await settle();
  act(() => void (filter.of = 'b'));
  expect(container.textContent).toBe('dimmed');
  await settle();
  expect(container.textContent).toBe('clear');
});

test('a failed `more()` shows, and goes with the next one', async () => {
  const { container } = render(<More />);
  await settle();
  filter.fails = true;
  act(() => void feed.more());
  await settle();
  expect(container.textContent).toBe('try again');
  filter.fails = false;
  act(() => void feed.more());
  await settle();
  expect(container.textContent).toBe('pages 2');
});

test('is `false` in the HTML of a server', () => {
  expect(renderToString(<Dimmed />)).toBe('<p>clear</p>');
});
