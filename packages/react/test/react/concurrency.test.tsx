// Concurrent rendering: tearing checks, thrown-away renders, staged inputs, and time slicing.
import { act, render, screen } from '@testing-library/react';
import { startTransition, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  ConcurrentReader,
  ConcurrentReaderFn,
  HookReturnedFn,
  NewlyFirst,
  NewlyFirstFn,
  NewlySecond,
  RenderPropFn,
  StagedInputs,
  type StagedHooks,
} from './fixtures/concurrency';
import { Slow } from './fixtures/render-mode';
import { cart, count, extra, reset } from './fixtures/store';
import { renders } from './helpers';

beforeEach(() => {
  reset();
  delete renders.ConcurrentReader;
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function withoutAct<T>(fn: () => Promise<T>): Promise<T> {
  const globals = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = globals.IS_REACT_ACT_ENVIRONMENT;
  globals.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    return await fn();
  } finally {
    globals.IS_REACT_ACT_ENVIRONMENT = previous;
  }
}

describe('ScopeStore concurrent consistency and staging', () => {
  test.each([false, true])(
    'P0 #1: startTransition yielding after newly reading state (via tracked fn: %s) does not tear or warn',
    async (useFn) => {
      const errors: unknown[] = [];
      vi.spyOn(console, 'error').mockImplementation((...args) => void errors.push(args));

      await withoutAct(async () => {
        const container = document.createElement('div');
        const root = createRoot(container);
        const log: string[] = [];
        let setReadNew!: (v: boolean) => void;
        const commits: string[] = [];
        let duringFn: (() => void) | undefined;

        function App() {
          const [readNew, set] = useState(false);
          setReadNew = set;
          useLayoutEffect(() => {
            commits.push(container.textContent ?? '');
          });
          const First = useFn ? NewlyFirstFn : NewlyFirst;
          return (
            <>
              <First readNew={readNew} log={log} during={duringFn} />
              {readNew && <NewlySecond log={log} />}
            </>
          );
        }

        try {
          flushSync(() => root.render(<App />));
          expect(commits).toEqual(['0']);

          let mutated = false;
          duringFn = () => {
            if (mutated) return;
            mutated = true;
            setTimeout(() => {
              log.push('mutate');
              extra.set(1);
            });
          };

          log.length = 0;
          startTransition(() => setReadNew(true));
          await vi.waitFor(() => expect(container.textContent).toBe('11'));

          // First saw 0 before yield, mutated during yield, Second saw 1; React must not commit '01'.
          expect(commits).toEqual(['0', '11']);
          expect(errors.map(String).join('\n')).not.toContain('should be cached');
        } finally {
          root.unmount();
        }
      });
    },
  );

  test.each([false, true])(
    'P0 #1 / #10: thrown-away concurrent render reading extra (via tracked fn: %s) does not subscribe or overwrite count',
    async (useFn) => {
      await withoutAct(async () => {
        const container = document.createElement('div');
        const root = createRoot(container);
        let setReadExtra!: (v: boolean) => void;
        let setTick!: (v: number) => void;
        const log: string[] = [];

        function App() {
          const [readExtra, setR] = useState(false);
          const [tick, setT] = useState(0);
          setReadExtra = setR;
          setTick = setT;
          const Reader = useFn ? ConcurrentReaderFn : ConcurrentReader;
          return (
            <>
              <Reader readExtra={readExtra} />
              {readExtra && <Slow name="yield" log={log} />}
              <span data-testid="tick">{tick}</span>
            </>
          );
        }

        try {
          flushSync(() => root.render(<App />));
          expect(count.subs.size).toBe(1);
          expect(extra.subs.size).toBe(0);
          const rendersBefore = renders.ConcurrentReader!;

          // Start a transition that switches ConcurrentReader to read `extra` and yields in Slow.
          let renderedTransition = false;
          startTransition(() => {
            renderedTransition = true;
            setReadExtra(true);
          });
          // Wait one macrotask if needed? No, startTransition schedules via MessageChannel; let Slow yield!
          await vi.waitFor(() => expect(renderedTransition && log.length > 0).toBe(true));

          // Preempt with flushSync keeping readExtra = false, bumping extra before & after.
          extra.set(1);
          flushSync(() => {
            setReadExtra(false);
            setTick(1);
          });

          expect(container.querySelector('[data-testid="reader"]')?.textContent).toBe('0');
          expect(count.subs.size).toBe(1);
          expect(extra.subs.size).toBe(0);

          const rendersAfterFlush = renders.ConcurrentReader!;
          // Mutating `extra` later must not trigger a re-render of ConcurrentReader.
          extra.set(2);
          await new Promise((r) => setTimeout(r, 30));
          expect(renders.ConcurrentReader).toBe(rendersAfterFlush);
          expect(rendersAfterFlush).toBeGreaterThanOrEqual(rendersBefore);
          // Even bumping committed `count` after `extra` changed must keep reading `count`.
          count.set(5);
          await vi.waitFor(() =>
            expect(container.querySelector('[data-testid="reader"]')?.textContent).toBe('5'),
          );
        } finally {
          root.unmount();
        }
      });
    },
  );

  test('activeSeen survives withRunes return for render props calling useModuleFunction on mount', () => {
    render(<RenderPropFn />);
    expect(screen.getByTestId('slot').textContent).toBe('0');
    act(() => {
      extra.set(42);
    });
    expect(screen.getByTestId('slot').textContent).toBe('42');
  });

  test('activeSeen survives withRunes return for custom hook returning wrapped function on mount', () => {
    render(<HookReturnedFn />);
    expect(screen.getByTestId('hook-fn').textContent).toBe('0');
    act(() => {
      extra.set(77);
    });
    expect(screen.getByTestId('hook-fn').textContent).toBe('77');
  });
});

describe('useInputs staging', () => {
  test('P1 #10: thrown-away startTransition with changed Fresh input does not abort $derived or restart $effect', async () => {
    await withoutAct(async () => {
      const container = document.createElement('div');
      const root = createRoot(container);
      const signals: AbortSignal[] = [];
      let derivedRuns = 0;
      let effectRuns = 0;
      let effectCleanups = 0;
      const hooks: StagedHooks = {
        onSignal: (s) => signals.push(s),
        onDerivedRun: () => derivedRuns++,
        onEffectRun: () => effectRuns++,
        onEffectCleanup: () => effectCleanups++,
      };
      const log: string[] = [];

      let setN!: (n: number) => void;
      let setTag!: (t: string) => void;
      let preempted = false;
      let runsDuringFlush = -1;
      let duringFn: (() => void) | undefined;

      function App() {
        const [n, updateN] = useState(1);
        const [tag, updateTag] = useState('init');
        setN = updateN;
        setTag = updateTag;
        return (
          <>
            <StagedInputs n={n} tag={tag} hooks={hooks} />
            {n === 2 && <Slow name="s1" log={log} during={duringFn} />}
            {n === 2 && <Slow name="s2" log={log} />}
          </>
        );
      }

      try {
        flushSync(() => root.render(<App />));
        expect(derivedRuns).toBe(1);
        expect(effectRuns).toBe(1);
        expect(effectCleanups).toBe(0);
        expect(signals).toHaveLength(1);
        expect(signals[0]!.aborted).toBe(false);

        duringFn = () => {
          if (preempted) return;
          setTimeout(() => {
            preempted = true;
            const beforeFlush = derivedRuns;
            flushSync(() => {
              setN(1);
              setTag('sync');
            });
            runsDuringFlush = derivedRuns - beforeFlush;
          });
        };

        startTransition(() => setN(2));
        await vi.waitFor(() => expect(preempted).toBe(true));

        expect(container.querySelector('[data-testid="staged"]')?.textContent).toBe('10 sync');
        expect(signals[0]!.aborted).toBe(false);
        expect(runsDuringFlush).toBe(0);
        expect(effectRuns).toBe(1);
        expect(effectCleanups).toBe(0);
      } finally {
        root.unmount();
      }
    });
  });
});

describe('time slicing render mode', () => {
  test('P0 #2 (2c): external shared-state writes succeed between slices while Slice 2 plain component still gets snapshots', async () => {
    cart.items.push({ name: 'item' });
    await withoutAct(async () => {
      const container = document.createElement('div');
      const root = createRoot(container);
      const log: string[] = [];
      const writes: string[] = [];
      const snapshots: boolean[] = [];
      let queued = false;

      function PlainQueuer() {
        if (!queued) {
          queued = true;
          queueMicrotask(() => {
            try {
              count.set(99);
              writes.push('ok');
            } catch (error) {
              writes.push(String(error));
            }
          });
        }
        return null;
      }

      function PlainSecond() {
        snapshots.push(Object.isFrozen(cart.items[0]));
        return <span>{cart.items[0]?.name}</span>;
      }

      try {
        startTransition(() =>
          root.render(
            <>
              <PlainQueuer />
              <Slow name="Slice1" log={log} />
              <PlainSecond />
            </>,
          ),
        );

        await vi.waitFor(() => expect(snapshots.length).toBeGreaterThan(0));
        expect(writes).toEqual(['ok']);
        expect(snapshots.at(-1)).toBe(true);
      } finally {
        root.unmount();
      }
    });
  });
});
