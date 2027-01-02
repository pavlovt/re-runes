// The hostile matrix: every way of following state, in every situation that has broken one.
// Each situation ends with the same checks: all readers agree with the state, nothing
// renders after unmount, and state can be changed again afterwards. A new kind of reader
// or a new situation goes in the tables below; DESIGN.md ("Invariants") says why.
import { act, render, screen } from '@testing-library/react';
import { StrictMode, Suspense, startTransition, useLayoutEffect, useState, type ReactElement } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ErrorBoundary, renders } from '../helpers';
import {
  CallReader,
  ComputedKeyReader,
  DerivedReader,
  EffectReader,
  FactoryOfReader,
  HeldFactoryReader,
  HeldFieldReader,
  HeldListReader,
  LocalDerivedReader,
  MapKeyReader,
  MemberBriefReader,
  MemberFromCallReader,
  MemberInObjectReader,
  MemberKeptReader,
  MemberReader,
  ModuleReader,
  Suspend,
  ThemeText,
  Thrower,
  effects,
  type Slow,
} from '../sources/hostile';
import { reset, shared, shows } from '../sources/hostile-store.rune';
import { Theme } from '../sources/persisted';

type Kind = keyof typeof shows;
type Reader = (props: { id: string; slow?: Slow; of?: string }) => ReactElement;

const KINDS: Record<Kind, Reader> = {
  module: ModuleReader,
  derived: DerivedReader,
  localDerived: LocalDerivedReader,
  effect: EffectReader,
  heldField: HeldFieldReader,
  heldFactory: HeldFactoryReader,
  heldList: HeldListReader,
  member: MemberReader,
  memberInObject: MemberInObjectReader,
  memberFromCall: MemberFromCallReader,
  memberBrief: MemberBriefReader,
  memberKept: MemberKeptReader,
  factoryOf: FactoryOfReader,
  call: CallReader,
  computedKey: ComputedKeyReader,
  mapKey: MapKeyReader,
};

beforeEach(() => {
  reset();
  for (const id of Object.keys(renders)) delete renders[id];
  for (const id of Object.keys(effects)) delete effects[id];
  // React reports the errors of a boundary, and some mismatches, through the console.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

/** What every reader of `kind` in `container` shows. */
const shown = (container: ParentNode, kind: Kind) =>
  Array.from(container.querySelectorAll(`[data-reader="${kind}"]`), (el) => el.textContent);

/** Every reader shows what `shared.n` is now (or `n`), and nothing else. */
function expectAgree(container: ParentNode, kind: Kind, n = shared.n) {
  const all = shown(container, kind);
  expect(all.length).toBeGreaterThan(0);
  expect(all).toEqual(all.map(() => String(shows[kind](n))));
}

/** Changes state the way an event handler does, outside any render. */
const write = (n: number) => act(() => void (shared.n = n));

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

describe.each(Object.keys(KINDS) as Kind[])('%s reader', (kind) => {
  const R = KINDS[kind];

  test('StrictMode: updates once, and nothing renders after unmount', () => {
    const { container, unmount } = render(
      <StrictMode>
        <R id="a" />
        <R id="b" />
      </StrictMode>,
    );
    expectAgree(container, kind, 0);
    write(3);
    expectAgree(container, kind, 3);
    if (kind === 'effect') expect(effects).toEqual({ a: 3, b: 3 });

    unmount();
    const before = { ...renders };
    write(4);
    expect(renders).toEqual(before);
  });

  // React Compiler gives the second render of StrictMode what the first one has kept, and skips the call there. The
  // readers that take no argument (`of`) go through it as one more render.
  test('StrictMode: an argument that changes is followed', () => {
    const tree = (of: string) => (
      <StrictMode>
        <R id="a" of={of} />
      </StrictMode>
    );
    const { container, rerender, unmount } = render(tree('first'));
    expectAgree(container, kind, 0);
    rerender(tree('n'));
    write(3);
    expectAgree(container, kind, 3);
    rerender(tree('n'));
    write(4);
    expectAgree(container, kind, 4);

    unmount();
    const before = { ...renders };
    write(5);
    expect(renders).toEqual(before);
  });

  test('a write inside startTransition, with a reader that mounts in it, shows everywhere', () => {
    const tree = (count: number) => (
      <>
        {Array.from({ length: count }, (_, i) => (
          <R key={i} id={`r${i}`} />
        ))}
      </>
    );
    const { container, rerender } = render(tree(1));
    act(() =>
      startTransition(() => {
        shared.n = 5;
        rerender(tree(3));
      }),
    );
    expect(shown(container, kind)).toHaveLength(3);
    expectAgree(container, kind, 5);
    write(6);
    expectAgree(container, kind, 6);
  });

  // Readers in a boundary that suspended on mount subscribe when it is revealed. (A write made while a boundary is suspended on an
  // update is left out: in jsdom, under act, plain useSyncExternalStore readers never reveal it
  // either, with or without runes.)
  test('readers in a boundary that suspended on mount follow state once it resolves', async () => {
    const { promise, resolve } = deferred();
    let container!: HTMLElement;
    // Rendered inside an async act, as React needs to see the promise settle.
    await act(async () => {
      container = render(
        <>
          <R id="a" />
          <Suspense fallback={<p>waiting</p>}>
            <Suspend promise={promise} />
            <R id="in" />
          </Suspense>
          <R id="b" />
        </>,
      ).container;
    });
    expect(container.textContent).toContain('waiting');
    expectAgree(container, kind, 0);

    await act(async () => resolve());
    expect(container.textContent).not.toContain('waiting');
    expect(shown(container, kind)).toHaveLength(3);
    write(7);
    expectAgree(container, kind, 7);
    expect(screen.getByTestId('suspend').textContent).toBe('7');
  });

  test('a write while an error boundary shows its fallback', () => {
    const tree = (fail: boolean) => (
      <>
        <R id="a" />
        <ErrorBoundary fallback={<p>failed</p>}>
          <Thrower fail={fail} />
        </ErrorBoundary>
        <R id="b" />
      </>
    );
    const { container, rerender } = render(tree(false));
    rerender(tree(true));
    expect(container.textContent).toContain('failed');
    write(9);
    expectAgree(container, kind, 9);
  });

  test('two roots share state, and one can unmount', () => {
    const first = render(<R id="a" />);
    const second = render(<R id="b" />, { container: document.body.appendChild(document.createElement('div')) });
    write(2);
    expectAgree(first.container, kind, 2);
    expectAgree(second.container, kind, 2);

    second.unmount();
    const before = renders.b;
    write(3);
    expect(renders.b).toBe(before);
    expectAgree(first.container, kind, 3);
  });

  test('a write between time slices does not tear', async () => {
    const globals = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const previous = globals.IS_REACT_ACT_ENVIRONMENT;
    globals.IS_REACT_ACT_ENVIRONMENT = false;
    const log: string[] = [];
    const seen: (string | null)[][] = [];
    const container = document.createElement('div');
    const root = createRoot(container);
    function Probe() {
      useLayoutEffect(() => void seen.push(shown(container, kind)));
      return null;
    }
    // Due while A is still busy, so it runs when React yields, before B.
    let scheduled = false;
    const during = () => {
      if (scheduled) return;
      scheduled = true;
      setTimeout(() => void (shared.n = 2));
    };
    try {
      startTransition(() =>
        root.render(
          <>
            <R id="a" slow={{ log, during }} />
            <R id="b" slow={{ log }} />
            <Probe />
          </>,
        ),
      );
      await vi.waitFor(() => expect(seen.length).toBeGreaterThan(0));
      await vi.waitFor(() => expect(shared.n).toBe(2));
      for (const commit of seen) expect(new Set(commit).size).toBe(1);
      await vi.waitFor(() => expectAgree(container, kind, 2));
    } finally {
      root.unmount();
      globals.IS_REACT_ACT_ENVIRONMENT = previous;
    }
  });

  // `transition-writes.test.tsx` has the other cases of such a write.
  test('a transition whose own render causes a write is not started over for each', async () => {
    const globals = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const previous = globals.IS_REACT_ACT_ENVIRONMENT;
    globals.IS_REACT_ACT_ENVIRONMENT = false;
    const container = document.createElement('div');
    const root = createRoot(container);
    let makes = 0;
    function Maker() {
      useState(() => {
        if (++makes <= 20) setTimeout(() => void shared.n++);
      });
      return null;
    }
    function Busy() {
      const until = performance.now() + 4;
      while (performance.now() < until);
      return null;
    }
    const stays = <R id="a" />;
    const busy = Array.from({ length: 10 }, (_, i) => <Busy key={i} />);
    try {
      root.render(<>{stays}</>);
      await vi.waitFor(() => expectAgree(container, kind, 0));
      // The subscriptions come after the paint.
      await new Promise((done) => setTimeout(done, 20));
      startTransition(() => root.render(<>{stays}<Maker />{busy}<R id="b" /></>));
      await vi.waitFor(() => expect(shown(container, kind)).toHaveLength(2), { timeout: 10_000 });
      expect(makes).toBeLessThanOrEqual(2);
      await vi.waitFor(() => expect(shared.n).toBe(makes));
      await vi.waitFor(() => expectAgree(container, kind));
    } finally {
      root.unmount();
      globals.IS_REACT_ACT_ENVIRONMENT = previous;
    }
  });
});

describe('hydration', () => {
  let roots: Root[];
  let errors: unknown[];

  beforeEach(() => {
    roots = [];
    errors = [];
  });

  afterEach(async () => {
    await act(async () => roots.forEach((root) => root.unmount()));
  });

  async function hydrate(html: string, element: ReactElement) {
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = html;
    await act(async () => {
      roots.push(hydrateRoot(container, element, { onRecoverableError: (error) => void errors.push(error) }));
    });
    return container;
  }

  // A second root hydrates when the first has already subscribed to the same value, so no
  // 0 -> 1 subscriber transition lets the value leave its server fallback.
  test('a second root leaves the server fallback of persisted state', async () => {
    localStorage.setItem('prefs', JSON.stringify({ theme: 'dark', size: 1 }));
    const html = renderToString(<Theme />);
    expect(html).toContain('light');

    const first = await hydrate(html, <Theme />);
    const second = await hydrate(html, <Theme />);
    expect(first.textContent).toBe('dark');
    expect(second.textContent).toBe('dark');
    expect(errors).toEqual([]);
  });

  test('a second root leaves the server fallback of a persisted value in a module $state', async () => {
    localStorage.setItem('hostile-theme', JSON.stringify('dark'));
    const html = renderToString(<ThemeText />);
    expect(html).toContain('light');

    const first = await hydrate(html, <ThemeText />);
    const second = await hydrate(html, <ThemeText />);
    expect(first.textContent).toBe('dark');
    expect(second.textContent).toBe('dark');
    expect(errors).toEqual([]);
  });
});
