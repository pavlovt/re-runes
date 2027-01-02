// `useFactory(create, [deps])`: an instance that follows the values of a render, with and without React Compiler.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { startTransition, StrictMode, Suspense } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Loaded, Named, Unstable, Waits } from '../sources/factory-deps';
import { asked, log, view } from '../sources/factory-deps.rune';

const text = () => document.querySelector('b')?.textContent;
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

beforeEach(() => {
  log.length = 0;
  asked.length = 0;
  view.page = 1;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test('a new value makes a new instance, and ends the effects of the one before', () => {
  const { rerender, unmount } = render(<Named name="a" />);
  fireEvent.click(screen.getByText('count'));
  fireEvent.click(screen.getByText('other'));
  expect(text()).toBe('a 1 1');
  expect(log).toEqual(['make a', 'start a 0', 'stop a', 'start a 1']);
  log.length = 0;
  rerender(<Named name="a" />);
  expect(log).toEqual([]);
  rerender(<Named name="b" />);
  expect(text()).toBe('b 0 1');
  expect(log).toEqual(['make b', 'stop a', 'start b 0']);
  fireEvent.click(screen.getByText('count'));
  expect(text()).toBe('b 1 1');
  log.length = 0;
  unmount();
  expect(log).toEqual(['stop b']);
});

test('no frame shows the old instance for the new value', async () => {
  const seen: unknown[] = [];
  const Watch = ({ path }: { path: string }) => {
    return <div ref={() => void seen.push([path, text()])}><Loaded path={path} /></div>;
  };
  const { rerender } = render(<Watch path="a" />);
  await settle();
  await act(async () => asked[0]!.answer('A'));
  expect(text()).toBe('A');
  seen.length = 0;
  rerender(<Watch path="b" />);
  expect(seen).toContainEqual(['b', 'loading']);
  expect(seen).not.toContainEqual(['b', 'A']);
  expect(text()).toBe('loading');
});

test('a resource in it follows a prop and state, and the request of the one before is ended', async () => {
  const { rerender } = render(<Loaded path="a" />);
  await settle();
  rerender(<Loaded path="b" />);
  await settle();
  expect(asked.map(({ url, signal }) => [url, signal.aborted])).toEqual([['a?1', true], ['b?1', false]]);
  await act(async () => asked[1]!.answer('B'));
  expect(text()).toBe('B');
  await act(async () => void (view.page = 2));
  await settle();
  expect(asked.map(({ url }) => url)).toEqual(['a?1', 'b?1', 'b?2']);
  await act(async () => asked[2]!.answer('B2'));
  expect(text()).toBe('B2');
});

test('in StrictMode one instance is left running', () => {
  const { rerender } = render(<Named name="a" />, { wrapper: StrictMode });
  rerender(<Named name="b" />);
  const running = log.filter((line) => line.startsWith('start')).length - log.filter((line) => line.startsWith('stop')).length;
  expect(running).toBe(1);
  expect(log.at(-1)).toBe('start b 0');
});

test('an instance of a render that is thrown away starts nothing', async () => {
  let go!: () => void;
  const until = new Promise<void>((resolve) => (go = resolve));
  const app = (name: string, wait: Promise<void> | null) => <Suspense fallback="waits"><Waits name={name} until={wait} /></Suspense>;
  const { rerender } = render(app('a', null));
  await act(async () => startTransition(() => rerender(app('b', until))));
  expect(text()).toBe('a 0');
  expect(log.filter((line) => /start|stop/.test(line))).toEqual(['start a 0']);
  await act(async () => rerender(app('a', null)));
  expect(text()).toBe('a 0');
  expect(log.filter((line) => /start|stop/.test(line))).toEqual(['start a 0']);
  await act(async () => go());
  expect(text()).toBe('a 0');
});

test('warns when an object in the list is a new one in each render', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { rerender } = render(<Named name="0" />);
  for (let i = 1; i < 15; i++) rerender(<Named name={String(i)} />);
  expect(warn).not.toHaveBeenCalled();
  rerender(<Unstable name="0" />);
  for (let i = 1; i < 15; i++) rerender(<Unstable name={String(i)} />);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn.mock.calls[0]![0]).toContain('useFactory made a new instance in each of the last 10 renders');
});
