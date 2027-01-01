// Writes that come while React renders a transition in time slices. An update that React does at
// once throws the unfinished transition away, so a write that the transition itself causes would
// start it over again and again (DESIGN.md, "Decisions after M71: the priority of an update").
import { Suspense, startTransition, use, useLayoutEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Copier, Input, OtherReader, Reader } from '../sources/transition';
import { shared } from '../sources/transition-store.rune';

const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let actBefore: boolean | undefined;
let root: Root;
let container: HTMLElement;
let makes = 0;

beforeEach(() => {
  // Time slices are what is tested, and `act` has none.
  actBefore = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = false;
  shared.n = shared.other = shared.unread = makes = 0;
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  root.unmount();
  container.remove();
  env.IS_REACT_ACT_ENVIRONMENT = actBefore;
});

/** Writes in a timer that its first render starts, as an editor that says it was created. */
function Maker({ write }: { write: () => void }) {
  useState(() => {
    // Ends the loop that the tests look for before React does it, after 5 s.
    if (++makes <= 20) setTimeout(write);
  });
  return null;
}

/** Work for more than one time slice of React. */
function Slow() {
  const until = performance.now() + 4;
  while (performance.now() < until);
  return null;
}

const slow = Array.from({ length: 15 }, (_, i) => <Slow key={i} />);

let show: () => void;
function Screens({ stays, old, next }: { stays?: ReactNode; old?: ReactNode; next: ReactNode }) {
  const [moved, setMoved] = useState(false);
  show = () => startTransition(() => setMoved(true));
  return (
    <>
      {stays}
      {moved ? next : old}
      <b>{moved ? 'new' : 'old'}</b>
    </>
  );
}

const title = () => container.querySelector('b')?.textContent;
const readers = () => Array.from(container.querySelectorAll('i'), (el) => el.textContent);
const write = () => void shared.n++;

async function move(screens: ReactNode) {
  root.render(screens);
  await vi.waitFor(() => expect(title()).toBe('old'));
  show();
  await vi.waitFor(() => expect(title()).toBe('new'), { timeout: 10_000 });
}

describe('a write that the transition causes', () => {
  test('to state that nothing reads', async () => {
    await move(<Screens next={[<Maker key="m" write={() => void shared.unread++} />, slow]} stays={<Reader id="a" />} />);
    expect(makes).toBe(1);
  });

  test('to state that a component of the old screen reads', async () => {
    await move(<Screens old={<Reader id="a" />} next={[<Maker key="m" write={write} />, slow]} />);
    expect(makes).toBe(1);
  });

  test('to state that a component beside the transition reads', async () => {
    await move(<Screens stays={<Reader id="a" />} next={[<Maker key="m" write={write} />, slow]} />);
    expect(makes).toBe(1);
    await vi.waitFor(() => expect(readers()).toEqual(['1']));
  });

  // React sees at the end that the first reader is out of date, and renders once more, at once.
  test('to state that only the new screen reads', async () => {
    await move(
      <Screens next={[<Maker key="m" write={write} />, <Reader key="a" id="a" />, slow, <Reader key="b" id="b" />]} />,
    );
    expect(makes).toBe(2);
    await vi.waitFor(() => expect(readers()).toEqual(['2', '2']));
  });
});

describe('what a transition commits', () => {
  /** What the readers show when a commit is over, before the browser can paint. */
  function record() {
    const seen: (string | null)[][] = [];
    function Probe() {
      useLayoutEffect(() => queueMicrotask(() => void seen.push(readers())));
      return null;
    }
    return { seen, Probe };
  }

  test('a reader that mounts in it agrees with one that stays', async () => {
    const { seen, Probe } = record();
    await move(
      <Screens
        stays={<Reader id="a" />}
        next={[<Maker key="m" write={write} />, slow, <Reader key="b" id="b" />, <Probe key="p" />]}
      />,
    );
    expect(makes).toBe(1);
    expect(seen).toEqual([['1', '1']]);
  });

  test('so does one that had read before the write', async () => {
    const { seen, Probe } = record();
    await move(
      <Screens
        stays={<Reader id="a" />}
        next={[<Reader key="b" id="b" />, <Maker key="m" write={write} />, slow, <Reader key="c" id="c" />, <Probe key="p" />]}
      />,
    );
    // As for any reader that mounts: once more, at once.
    expect(makes).toBe(2);
    for (const commit of seen) expect(new Set(commit).size).toBe(1);
    await vi.waitFor(() => expect(readers()).toEqual(['2', '2', '2']));
  });

  test('a transition that waits for data does not hold an update back', async () => {
    let resolve!: () => void;
    const data = new Promise<void>((done) => (resolve = done));
    const Waits = () => (use(data), (<Reader id="b" />));
    root.render(
      <Suspense fallback="waiting">
        <Screens stays={<Reader id="a" />} next={<Waits />} />
      </Suspense>,
    );
    await vi.waitFor(() => expect(title()).toBe('old'));
    show();
    await new Promise((done) => setTimeout(done, 50));
    for (const n of ['1', '2']) {
      write();
      await vi.waitFor(() => expect(readers()).toEqual([n]));
    }
    expect(title()).toBe('old');
    resolve();
    await vi.waitFor(() => expect(readers()).toEqual(['2', '2']));
  });
});

describe('an update that has to be at once still is', () => {
  const shown = async (ui: ReactNode) => {
    root.render(ui);
    await vi.waitFor(() => expect(container.childNodes.length).toBeGreaterThan(0));
    // The subscriptions come after the paint.
    await new Promise((done) => setTimeout(done, 20));
  };

  test('in an event', async () => {
    await shown(<><button onClick={write} /><Reader id="a" /></>);
    container.querySelector('button')!.click();
    await Promise.resolve();
    expect(readers()).toEqual(['1']);
  });

  test('in an event, after a write that still waits', async () => {
    await shown(<><button onClick={() => void shared.other++} /><Reader id="a" /><OtherReader /></>);
    write();
    container.querySelector('button')!.click();
    await Promise.resolve();
    expect(container.textContent).toBe('11');
  });

  test('in flushSync', async () => {
    await shown(<Reader id="a" />);
    flushSync(write);
    expect(readers()).toEqual(['1']);
  });

  test('in startTransition', async () => {
    await shown(<Reader id="a" />);
    startTransition(write);
    await Promise.resolve();
    expect(readers()).toEqual(['1']);
  });

  test('in an effect', async () => {
    await shown(<><button onClick={write} /><Copier /><OtherReader /></>);
    container.querySelector('button')!.click();
    await Promise.resolve();
    expect(container.textContent).toBe('1');
  });

  test('in a controlled input, which keeps its caret', async () => {
    await shown(<Input />);
    const input = container.querySelector('input')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    input.focus();
    setValue.call(input, '123');
    input.setSelectionRange(1, 1);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect([input.value, input.selectionStart]).toEqual(['123', 1]);
  });
});

// What an app, or a test without `act`, sees of the priority: neither sooner nor later than React's own state.
test.each([
  ['in a timer', () => new Promise<void>((done) => setTimeout(done))],
  ['after an `await`', () => Promise.resolve()],
])('a write %s is shown together with a `setState` beside it', async (_, wait) => {
  let setOwn!: (n: number) => void;
  const commits: string[] = [];
  function Own() {
    const [own, set] = useState(0);
    setOwn = set;
    return <i>{own}</i>;
  }
  root.render(<><Reader id="a" /><Own /></>);
  await vi.waitFor(() => expect(readers()).toEqual(['0', '0']));
  await new Promise((done) => setTimeout(done, 20));
  const observer = new MutationObserver(() => void commits.push(readers().join()));
  observer.observe(container, { subtree: true, childList: true, characterData: true });
  for (const n of [1, 2]) {
    await wait();
    shared.n = n;
    setOwn(n);
  }
  // A `flushSync` that has no write in it does only what was at once already.
  const before = readers();
  flushSync(() => {});
  expect(readers()).toEqual(before);
  await vi.waitFor(() => expect(readers()).toEqual(['2', '2']));
  await Promise.resolve();
  observer.disconnect();
  for (const commit of commits) expect(['1,1', '2,2']).toContain(commit);
});

test('a write in a timer renders each reader once, and none after unmount', async () => {
  const onRender = vi.fn();
  root.render(<Input onRender={onRender} />);
  await vi.waitFor(() => expect(onRender).toHaveBeenCalled());
  await new Promise((done) => setTimeout(done, 20));
  onRender.mockClear();
  write();
  write();
  await new Promise((done) => setTimeout(done, 20));
  expect(onRender).toHaveBeenCalledTimes(1);
  write();
  root.unmount();
  await new Promise((done) => setTimeout(done, 20));
  expect(onRender).toHaveBeenCalledTimes(1);
});
