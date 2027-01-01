// `keyed`: a resource for each key, asked for by what a render has (a prop, an argument of a hook).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, Suspense, startTransition } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { renders } from '../helpers';
import { Suspend } from '../sources/hostile';
import { Called, Hooked, List, Maybe, Opened, Stepped, Taken, Thing } from '../sources/keyed';
import { asked, askedFor, openings, shown, things } from '../sources/keyed.rune';

let warn: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  asked.length = 0;
  shown.on = true;
  for (const id of Object.keys(renders)) delete renders[id];
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  expect(warn.mock.calls).toEqual([]);
  expect(error.mock.calls).toEqual([]);
  vi.restoreAllMocks();
});

/** Each test has ids of its own: a family of a module lasts as long as the module. */
let count = 0;
const fresh = (name: string) => `${name}${++count}`;
const answer = (index: number, value: string) => act(async () => asked[index]!.answer(value));
const texts = () => screen.getAllByText(/.*/, { selector: 'p' }).map((p) => p.textContent);

test('K1: a component that reads a member by a prop renders when its answer comes', async () => {
  const id = fresh('k1');
  render(
    <StrictMode>
      <Thing id={id} />
    </StrictMode>,
  );
  expect(texts()).toEqual(['loading']);
  expect(askedFor()).toEqual([id]);
  await answer(0, 'one');
  expect(texts()).toEqual(['one']);
  act(() => things.get(id)!.set('two'));
  expect(texts()).toEqual(['two']);
  expect(askedFor()).toEqual([id]);
});

test('K2: two keys at once each show their own, and the same key is one request', async () => {
  const [a, b] = [fresh('a'), fresh('b')];
  render(
    <>
      <Thing id={a} />
      <Thing id={b} />
      <Thing id={a} />
    </>,
  );
  expect(askedFor()).toEqual([a, b]);
  await answer(1, 'of b');
  expect(texts()).toEqual(['loading', 'of b', 'loading']);
  const before = renders[`thing ${b}`];
  await answer(0, 'of a');
  expect(texts()).toEqual(['of a', 'of b', 'of a']);
  expect(renders[`thing ${b}`]).toBe(before);
});

test('K3: a hook reads the member of the argument of this render', async () => {
  const [a, b] = [fresh('a'), fresh('b')];
  const log: string[] = [];
  const { rerender } = render(<Hooked id={a} log={log} />);
  await answer(0, 'A');
  rerender(<Hooked id={b} log={log} />);
  expect(texts()).toEqual(['- true']);
  rerender(<Hooked id={a} log={log} />);
  expect(texts()).toEqual(['A false']);
  await act(async () => {});
  expect(asked[1]!.signal.aborted).toBe(true);
  expect(askedFor()).toEqual([a, b]);
  // No render of `b` had anything of `a`, and none of the last `a` was loading.
  expect(log.filter((line) => line.startsWith(b)).every((line) => line === `${b}:- true`)).toBe(true);
  expect(log.at(-1)).toBe(`${a}:A false`);
  const lastOfB = log.map((line) => line.startsWith(b)).lastIndexOf(true);
  expect(log.slice(lastOfB + 1).every((line) => line === `${a}:A false`)).toBe(true);
});

// What one render of a component kept with React Compiler is there for the next one that React does at once, which then
// does not call `of`.
test.each([
  ['a component', Thing],
  ['a hook', ({ id }: { id: string }) => <Hooked id={id} log={[]} />],
  ['a method taken out of the family', Taken],
])('StrictMode: another key is asked for and shown, in %s (D-63)', async (_, Reader) => {
  const [a, b] = [fresh('a'), fresh('b')];
  const tree = (id: string) => (
    <StrictMode>
      <Reader id={id} />
    </StrictMode>
  );
  const { rerender } = render(tree(a));
  await answer(0, 'A');
  expect(texts()[0]).toContain('A');
  rerender(tree(b));
  expect(askedFor()).toEqual([a, b]);
  await answer(1, 'B');
  expect(texts()[0]).toContain('B');
  act(() => things.get(b)!.set('new'));
  expect(texts()[0]).toContain('new');
  // The key before is let go of.
  const before = renders[`thing ${b}`];
  act(() => things.get(a)!.set('unseen'));
  expect(renders[`thing ${b}`]).toBe(before);
});

test('another key in a component that sets state while it renders (D-63)', async () => {
  const [a, b] = [fresh('a'), fresh('b')];
  const { rerender } = render(<Stepped id={a} />);
  await answer(0, 'A');
  rerender(<Stepped id={b} />);
  expect(askedFor()).toEqual([a, b]);
  await answer(1, 'B');
  expect(texts()).toEqual(['B']);
});

test('the key may be an object that each render makes, read in a $derived', async () => {
  const { rerender } = render(<Called page={1} />);
  await answer(0, 'page one');
  expect(texts()).toEqual(['page one']);
  rerender(<Called page={2} />);
  expect(texts()).toEqual(['loading']);
  await answer(1, 'page two');
  expect(texts()).toEqual(['page two']);
  expect(askedFor()).toEqual(['/a?1', '/a?2']);
});

test('`of` may be called on a condition', async () => {
  const id = fresh('maybe');
  shown.on = false;
  render(<Maybe id={id} />);
  expect(texts()).toEqual(['off']);
  expect(asked).toEqual([]);
  act(() => void (shown.on = true));
  expect(texts()).toEqual(['loading']);
  await answer(0, 'here');
  expect(texts()).toEqual(['here']);
});

test('a family of paged resources: the button asks for the next page of the list of its key', async () => {
  const id = fresh('list-');
  render(<List id={id} />);
  await answer(0, 'p1');
  expect(texts()).toEqual(['p1']);
  const button = screen.getByRole('button') as HTMLButtonElement;
  expect(button.disabled).toBe(false);
  act(() => void fireEvent.click(button));
  expect(button.textContent).toBe('loading more');
  expect(texts()).toEqual(['p1']);
  await answer(1, 'p2.');
  expect(texts()).toEqual(['p1 p2.']);
  expect(button.textContent).toBe('more');
  expect(button.disabled).toBe(true);
  expect(askedFor()).toEqual([`${id}1`, `${id}2`]);
});

test('more keys on the screen than `max`, with the same key far apart, are one request each', async () => {
  const ids = Array.from({ length: 80 }, () => fresh('many'));
  const all = [...ids, ...ids];
  const { rerender } = render(<>{all.map((id, i) => <Thing key={i} id={id} />)}</>);
  expect(askedFor()).toEqual(ids);
  await act(async () => asked.forEach(({ id, answer }) => answer(`of ${id}`)));
  rerender(<>{all.map((id, i) => <Thing key={i} id={id} />)}</>);
  expect(texts()).toEqual(all.map((id) => `of ${id}`));
  expect(asked).toHaveLength(80);
});

test('more keys than `max` in a first render that takes long are one request each (D-62)', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    const ids = Array.from({ length: 80 }, () => fresh('slow'));
    const Busy = () => (vi.setSystemTime(Date.now() + 100), null);
    render(ids.map((id) => [<Busy key={`busy ${id}`} />, <Thing key={id} id={id} />]));
    expect(askedFor()).toEqual(ids);
    await act(async () => asked.forEach(({ id, answer }) => answer(`of ${id}`)));
    expect(askedFor()).toEqual(ids);
    expect(texts()).toEqual(ids.map((id) => `of ${id}`));
    act(() => things.get(ids[0]!)!.set('written'));
    expect(texts()[0]).toBe('written');
  } finally {
    vi.useRealTimers();
  }
});

test.each([false, true])('`max: 0`: each opening starts at the first page (D-36, StrictMode %s)', async (strict) => {
  const id = fresh('opened');
  const page = (shows: boolean) => {
    const list = shows ? [<Opened key="1" id={id} />, <Opened key="2" id={id} />] : null;
    return strict ? <StrictMode>{list}</StrictMode> : <>{list}</>;
  };
  const { rerender } = render(page(true));
  expect(askedFor()).toEqual([`${id}1`]);
  await answer(0, 'p1');
  fireEvent.click(screen.getAllByText('p1')[0]!);
  await answer(1, 'p2');
  expect(texts()).toEqual(['p1 p2', 'p1 p2']);
  await act(async () => rerender(page(false)));
  expect(openings.values()).toEqual([]);

  rerender(page(true));
  expect(texts()).toEqual(['loading', 'loading']);
  expect(askedFor()).toEqual([`${id}1`, `${id}2`, `${id}1`]);
  await answer(2, 'new1');
  expect(texts()).toEqual(['new1', 'new1']);
});

test('`max: 0`: a component that takes the place of another in one commit keeps the resource', async () => {
  const id = fresh('moved');
  const { rerender } = render(<Opened key="1" id={id} />);
  await answer(0, 'p1');
  await act(async () => rerender(<Opened key="2" id={id} />));
  expect(texts()).toEqual(['p1']);
  expect(askedFor()).toEqual([`${id}1`]);
  // The network returns: what is fresh is not asked for again.
  await act(async () => void window.dispatchEvent(new Event('online')));
  expect(askedFor()).toEqual([`${id}1`]);
  await act(async () => void openings.get(id)!.invalidate());
  await answer(1, 'p1');
  expect(openings.values()).toHaveLength(1);
});

test('`max: 0`: a first render that takes longer than a second is one request each', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    const ids = Array.from({ length: 30 }, () => fresh('slow'));
    const Busy = () => (vi.setSystemTime(Date.now() + 100), null);
    const { unmount } = render(ids.map((id) => [<Busy key={`busy ${id}`} />, <Opened key={id} id={id} />]));
    expect(askedFor()).toEqual(ids.map((id) => `${id}1`));
    await act(async () => asked.forEach(({ id, answer }) => answer(`of ${id}`)));
    expect(askedFor()).toHaveLength(ids.length);
    expect(texts()).toEqual(ids.map((id) => `of ${id}1`));
    await act(async () => unmount());
    expect(openings.values()).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});

test('K7: a render that is thrown away leaves a member that asked for nothing', async () => {
  const id = fresh('gone');
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  const { rerender } = render(<Suspense fallback={<p>waiting</p>}>{null}</Suspense>);
  await act(async () =>
    startTransition(() =>
      rerender(
        <Suspense fallback={<p>waiting</p>}>
          <Thing id={id} />
          <Suspend promise={promise} />
        </Suspense>,
      ),
    ),
  );
  rerender(<Suspense fallback={<p>waiting</p>}>{null}</Suspense>);
  await act(async () => resolve());
  expect(askedFor()).toEqual([]);
  expect(things.get(id)!.current).toBeUndefined();
});

test('K8: hydration shows the fallback, then asks', async () => {
  const id = fresh('hydrated');
  // jsdom has a `document`, so this is the browser's answer to the same render: nothing yet.
  const html = renderToString(<Thing id={id} />);
  expect(html).toContain('loading');
  const errors: unknown[] = [];
  const container = document.body.appendChild(document.createElement('div'));
  container.innerHTML = html;
  let root!: ReturnType<typeof hydrateRoot>;
  await act(async () => {
    root = hydrateRoot(container, <Thing id={id} />, { onRecoverableError: (error) => void errors.push(error) });
  });
  expect(askedFor()).toEqual([id]);
  await answer(0, 'there');
  expect(container.textContent).toBe('there');
  expect(errors).toEqual([]);
  await act(async () => root.unmount());
  container.remove();
});
