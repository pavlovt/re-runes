// State in the URL, with and without React Compiler: the shared searchParam and
// the Next.js hook (over a stand-in for the router).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { beforeEach, expect, test } from 'vitest';
import { Filter, Pager, Sort } from '../sources/search';
import { calls } from '../stubs/next-navigation';

const text = (id: string) => screen.getByTestId(id).textContent;
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  window.history.replaceState(null, '', '/list');
  calls.length = 0;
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

test('the Next.js hook reads the URL and changes it through the router', () => {
  window.history.replaceState(null, '', '/list?size=30');
  render(<Filter />);
  expect(text('filter')).toBe('all');
  expect(text('size')).toBe('30');
  click('done');
  expect(text('filter')).toBe('done');
  expect(window.location.search).toBe('?size=30&filter=done');
  click('more');
  expect(text('size')).toBe('40');
  expect(calls).toEqual(['replace /list?size=30&filter=done', 'push /list?size=40&filter=done']);
});

test('the Next.js hook renders what the URL has on the server', () => {
  window.history.replaceState(null, '', '/list');
  expect(renderToString(<Filter />)).toContain('all');
});
