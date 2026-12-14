// State in the URL, with and without React Compiler: the shared searchParam and
// the Next.js hook (over a stand-in for the router).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Both, Filter, Other, Pager, Sort } from '../sources/search';
import { calls, deferred, land } from '../stubs/next-navigation';

const text = (id: string) => screen.getByTestId(id).textContent;
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  window.history.replaceState(null, '', '/list');
  calls.length = 0;
});
afterEach(() => {
  deferred.on = false;
  deferred.queue.length = 0;
  vi.useRealTimers();
});

test('a shared searchParam shows and changes the URL', () => {
  const { unmount } = render(
    <>
      <Pager />
      <Sort />
    </>,
  );
  expect(text('page')).toBe('page 1');
  click('next');
  expect(text('page')).toBe('page 2');
  expect(window.location.search).toBe('?page=2');
  // Back and Forward, and a link that has it.
  act(() => {
    window.history.replaceState(null, '', '/list?page=7&sort=date');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(text('page')).toBe('page 7');
  expect(text('sort')).toBe('sort date');
  unmount();
});

test('a shared searchParam is its default when rendered on the server', () => {
  window.history.replaceState(null, '', '/list?page=5');
  const html = renderToString(<Pager />).replaceAll('<!-- -->', '');
  expect(html).toContain('page 1');
});

const clicked = (name: string) => act(async () => void click(name));

test('the Next.js hook reads the URL and changes it through the router', async () => {
  window.history.replaceState(null, '', '/list?size=30');
  render(<Filter />);
  expect(text('filter')).toBe('all');
  expect(text('size')).toBe('30');
  await clicked('done');
  expect(text('filter')).toBe('done');
  expect(window.location.search).toBe('?size=30&filter=done');
  await clicked('more');
  expect(text('size')).toBe('40');
  expect(calls).toEqual(['replace /list?size=30&filter=done', 'push /list?size=40&filter=done']);
});

test('the Next.js hook renders what the URL has on the server', () => {
  window.history.replaceState(null, '', '/list');
  expect(renderToString(<Filter />)).toContain('all');
});

test('the Next.js hook: changes in one handler all stay, in one navigation', async () => {
  deferred.on = true;
  render(<Both />);
  await clicked('both');
  // Nothing has landed yet, as in a transition, and still one navigation has both.
  expect(window.location.search).toBe('');
  expect(calls).toEqual(['push /list?a=1&b=2']);
  act(() => land());
  expect(window.location.search).toBe('?a=1&b=2');
  expect(text('both')).toBe('1|2');
});

test('the Next.js hook: changes from two components before the first lands both stay', async () => {
  deferred.on = true;
  render(
    <>
      <Both />
      <Other />
    </>,
  );
  await act(async () => {
    click('x');
    click('c');
  });
  expect(calls).toEqual(['replace /list?a=x&c=3']);
  act(() => land());
  expect(window.location.search).toBe('?a=x&c=3');
});

test('the Next.js hook: writing the value that the URL has does not navigate', async () => {
  window.history.replaceState(null, '', '/list?a=1');
  render(<Both />);
  await clicked('same');
  expect(calls).toEqual([]);
  // Nor is a value that is on its way written again.
  deferred.on = true;
  await clicked('x');
  await clicked('x');
  expect(calls).toEqual(['replace /list?a=x']);
});

test('the Next.js hook: after a change landed, the next one starts from the URL as it is', async () => {
  deferred.on = true;
  render(<Both />);
  await clicked('x');
  act(() => land());
  // The URL changes by another route, such as Back.
  act(() => {
    window.history.replaceState(null, '', '/list?other=1');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await clicked('both');
  expect(calls.at(-1)).toBe('push /list?other=1&a=1&b=2');
});

test('the Next.js hook: a navigation that never lands is forgotten', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
  deferred.on = true;
  render(<Both />);
  await clicked('x');
  deferred.queue.length = 0;
  window.history.replaceState(null, '', '/list?kept=1');
  act(() => void vi.advanceTimersByTime(5000));
  await clicked('both');
  expect(calls.at(-1)).toBe('push /list?kept=1&a=1&b=2');
});
