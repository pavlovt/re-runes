// persisted state in components, with and without React Compiler.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Draft, Sized, Theme } from '../sources/persisted';
import { prefs } from '../sources/persisted-store.rune';

const text = (id: string) => screen.getByTestId(id).textContent;
const tick = () => act(() => new Promise<void>((resolve) => queueMicrotask(resolve)));

/** What another tab does. */
function otherTab(key: string, value: string) {
  localStorage.setItem(key, value);
  window.dispatchEvent(new StorageEvent('storage', { key, newValue: value, storageArea: localStorage }));
}

beforeEach(() => {
  prefs.current = { theme: 'light', size: 1 };
});

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

test('shared: a change is shown and stored', async () => {
  render(<Theme />);
  expect(text('theme')).toBe('light');
  fireEvent.click(screen.getByTestId('theme'));
  expect(text('theme')).toBe('dark');
  await tick();
  expect(JSON.parse(localStorage.getItem('prefs')!)).toEqual({ theme: 'dark', size: 1 });
});

test('shared: a change from another tab is shown', () => {
  render(
    <>
      <Theme />
      <Sized />
    </>,
  );
  act(() => otherTab('prefs', JSON.stringify({ theme: 'dark', size: 3 })));
  expect(text('theme')).toBe('dark');
  expect(text('size')).toBe('size 3');
});

test('shared: listened to only while shown', () => {
  const add = vi.spyOn(window, 'addEventListener');
  const remove = vi.spyOn(window, 'removeEventListener');
  const { unmount } = render(<Theme />);
  expect(add.mock.calls.filter(([type]) => type === 'storage')).toHaveLength(1);
  unmount();
  expect(remove.mock.calls.filter(([type]) => type === 'storage')).toHaveLength(1);
});

test("a component's own, in sessionStorage", async () => {
  sessionStorage.setItem('draft', '"kept"');
  const { unmount } = render(<Draft />);
  const input = screen.getByTestId('draft') as HTMLInputElement;
  expect(input.value).toBe('kept');
  fireEvent.change(input, { target: { value: 'typed' } });
  expect(input.value).toBe('typed');
  await tick();
  expect(sessionStorage.getItem('draft')).toBe('"typed"');
  unmount();
  // A new one reads it back.
  render(<Draft />);
  expect((screen.getByTestId('draft') as HTMLInputElement).value).toBe('typed');
});

test('hydrates with initial, then shows what is stored', async () => {
  prefs.current.theme = 'dark';
  const errors: unknown[] = [];
  vi.spyOn(console, 'error').mockImplementation((...args) => void errors.push(args));
  const container = document.createElement('div');
  container.innerHTML = renderToString(<Theme />);
  expect(container.textContent).toBe('light');
  document.body.append(container);
  let root: Root | undefined;
  await act(async () => {
    root = hydrateRoot(container, <Theme />, { onRecoverableError: (error) => void errors.push(error) });
  });
  expect(container.textContent).toBe('dark');
  expect(errors).toEqual([]);
  await act(async () => root!.unmount());
  container.remove();
});

test('flush(): written in the handler that asks for it', () => {
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  render(<Draft />);
  act(() => {
    screen.getByTestId('draft').focus();
    fireEvent.change(screen.getByTestId('draft'), { target: { value: 'now' } });
    expect(setItem).not.toHaveBeenCalled();
    fireEvent.blur(screen.getByTestId('draft'));
    expect(sessionStorage.getItem('draft')).toBe('"now"');
  });
});
