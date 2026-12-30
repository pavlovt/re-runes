// resource in components: lazy, shared, aborted when the last component goes.
import { act, render, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { graphEffect as effect } from '@re-runes/core';
import type { Resource } from '@re-runes/react/reactivity';
import { filter, item, requests } from '../sources/resource-store.rune';
import { Item } from '../sources/resource';
import { early, earlyRequests, lateRequests, swapRequests } from '../sources/resource-hydration.rune';
import { A, B, Early, Late } from '../sources/resource-hydration';
import { counter, makeTodos, TodoClient, TodoServer } from '../sources/resource-hydrate';

const text = () => screen.getByTestId('item').textContent;
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

test('shows loading, then the answer, and fetches again for a new source', async () => {
  expect(requests).toHaveLength(0);
  const { unmount } = render(
    <StrictMode>
      <Item />
    </StrictMode>,
  );
  expect(text()).toBe('loading');
  // StrictMode mounts twice, and one request is made.
  expect(requests).toHaveLength(1);
  const live = requests.filter((r) => !r.signal.aborted);
  await act(async () => live[0]!.answer('one'));
  await settle();
  expect(text()).toBe('one');

  act(() => {
    filter.id = 2;
  });
  expect(requests.at(-1)!.id).toBe(2);
  await act(async () => requests.at(-1)!.answer('two'));
  await settle();
  expect(text()).toBe('two');

  const last = requests.length;
  void item.refetch();
  expect(requests).toHaveLength(last + 1);
  unmount();
  await settle();
  expect(requests.at(-1)!.signal.aborted).toBe(true);
});

async function hydrate(element: React.ReactElement, errors: unknown[]) {
  const container = document.createElement('div');
  container.innerHTML = renderToString(element);
  document.body.append(container);
  const html = container.textContent;
  let root: Root | undefined;
  await act(async () => {
    root = hydrateRoot(container, element, { onRecoverableError: (error) => void errors.push(error) });
  });
  return { container, html, unmount: () => act(async () => root!.unmount()).then(() => container.remove()) };
}

test('hydrates with initial and loading, then shows the real values and fetches', async () => {
  const errors: unknown[] = [];
  vi.spyOn(console, 'error').mockImplementation((...args) => void errors.push(args));
  const { container, html, unmount } = await hydrate(<Late />, errors);
  expect(html).toBe('loading:seed');
  expect(errors).toEqual([]);
  // A fetch started after hydration.
  expect(lateRequests).toHaveLength(1);
  await act(async () => lateRequests[0]!.answer('real'));
  await settle();
  expect(container.textContent).toBe('done:real');
  expect(errors).toEqual([]);
  await unmount();
  vi.restoreAllMocks();
});

test('hydrates when the resource was started elsewhere and answered before hydration', async () => {
  const errors: unknown[] = [];
  vi.spyOn(console, 'error').mockImplementation((...args) => void errors.push(args));
  const stopOther = effect(() => void early.current);
  earlyRequests[0]!.answer('early');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(early.current).toBe('early');

  const { container, html, unmount } = await hydrate(<Early />, errors);
  // The markup is what the server would send, and matches.
  expect(html).toBe('loading:seed');
  expect(errors).toEqual([]);
  expect(container.textContent).toBe('done:early');
  stopOther();
  await unmount();
  vi.restoreAllMocks();
});

let flip!: () => void;
function Host() {
  const [first, setFirst] = useState(true);
  flip = () => setFirst((value) => !value);
  return first ? <A /> : <B />;
}

test('one reader handing over to another in a commit keeps the request', async () => {
  const { unmount } = render(<Host />);
  expect(swapRequests).toHaveLength(1);
  act(() => flip());
  await settle();
  expect(swapRequests).toHaveLength(1);
  expect(swapRequests[0]!.signal.aborted).toBe(false);
  expect(screen.getByTestId('b').textContent).toBe('B L:');
  unmount();
});

test('going back to an earlier source shows its data in the same render', async () => {
  const seen: string[] = [];
  function Probe() {
    seen.push(`${item.current ?? '-'}:${item.loading ? 'L' : 'D'}`);
    return <p data-testid="probe">{seen.at(-1)}</p>;
  }
  const { unmount } = render(<Probe />);
  await act(async () => requests.filter((r) => !r.signal.aborted).at(-1)!.answer('two'));
  await settle();
  act(() => {
    filter.id = 3;
  });
  await act(async () => requests.at(-1)!.answer('three'));
  await settle();
  seen.length = 0;
  act(() => {
    filter.id = 2;
  });
  // Rendered once for the new source, with its data, and no render without it.
  expect(seen.every((entry) => entry.startsWith('two:'))).toBe(true);
  expect(text2()).toBe('two:L');
  unmount();
});
const text2 = () => screen.getByTestId('probe').textContent;

test('a resource loaded on the server hydrates without a request', async () => {
  const errors: unknown[] = [];
  vi.spyOn(console, 'error').mockImplementation((...args) => void errors.push(args));
  counter.fetches = 0;

  // The server: no `document`, a resource of the request, loaded before rendering.
  vi.stubGlobal('document', undefined);
  let html: string;
  let dehydrated;
  try {
    const server = makeTodos();
    await server.load();
    dehydrated = JSON.parse(JSON.stringify(server.dehydrate()));
    html = renderToString(<TodoServer data={server} />);
  } finally {
    vi.unstubAllGlobals();
  }
  expect(html.replaceAll('<!-- -->', '')).toContain('done:data of list');
  expect(counter.fetches).toBe(1);

  // The client: given what the server found, it shows it, and asks for nothing.
  let client!: Resource<string>;
  const container = document.createElement('div');
  container.innerHTML = html;
  document.body.append(container);
  let root: Root | undefined;
  await act(async () => {
    root = hydrateRoot(container, <TodoClient hydrate={dehydrated} expose={(data) => (client = data)} />, {
      onRecoverableError: (error) => void errors.push(error),
    });
  });
  await settle();
  expect(container.textContent).toBe('done:data of list');
  expect(counter.fetches).toBe(1);
  expect(errors).toEqual([]);

  // After that it fetches as usual.
  await act(async () => void client.invalidate());
  await settle();
  expect(counter.fetches).toBe(2);
  await act(async () => root!.unmount());
  container.remove();
  vi.restoreAllMocks();
});

// M67: the way for a loader or a Server Component to see a failed request.
test('load({ throw: true }) rejects with what the request threw, on the server', async () => {
  const { resource } = await import('@re-runes/react/reactivity');
  const down = new Error('down');
  vi.stubGlobal('document', undefined);
  try {
    const failing = resource(
      () => 'a',
      async () => {
        throw down;
      },
    );
    await expect(failing.load({ throw: true })).rejects.toBe(down);
    await expect(failing.load()).resolves.toBeUndefined();
    expect(failing.error).toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
  }
});
