// Concurrent rendering: tearing checks, thrown-away renders, staged inputs, and time slicing.
import { keySources } from '@re-runes/core';
import { act, render, screen } from '@testing-library/react';
import { startTransition, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, inject, test, vi } from 'vitest';
import { useModuleFunction, useModuleRune, useRuneScope, withRunes } from '../../src/internal';
import {
  BranchFn,
  CompilerSkippedFn,
  ConcurrentReader,
  ConcurrentReaderFn,
  DirectAndBranchFn,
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
import {
  type BranchMode,
  boxState,
  resetConcurrencyStore,
  skippedCallReads,
} from './sources/concurrency-store.rune';

beforeEach(() => {
  reset();
  resetConcurrencyStore();
  delete renders.ConcurrentReader;
  delete renders.BranchFn;
  delete renders.DirectAndBranchFn;
  delete renders.CompilerSkippedFn;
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

  test('#12(c): un-mutated preemption of startTransition switching branch does not leak extra subscription', async () => {
    await withoutAct(async () => {
      const container = document.createElement('div');
      const root = createRoot(container);
      let setReadExtra!: (v: boolean) => void;
      let setTick!: (v: number) => void;
      const log: string[] = [];
      const commits: string[] = [];
      let preempted = false;
      let duringFn: (() => void) | undefined;

      function App() {
        const [readExtra, setR] = useState(false);
        const [tick, setT] = useState(0);
        setReadExtra = setR;
        setTick = setT;
        useLayoutEffect(() => {
          commits.push(container.querySelector('[data-testid="reader"]')?.textContent ?? '');
        });
        return (
          <>
            <ConcurrentReaderFn readExtra={readExtra} />
            {readExtra && <Slow name="s1" log={log} during={duringFn} />}
            {readExtra && <Slow name="s2" log={log} />}
            <span data-testid="tick">{tick}</span>
          </>
        );
      }

      try {
        flushSync(() => root.render(<App />));
        expect(count.subs.size).toBe(1);
        expect(extra.subs.size).toBe(0);
        expect(commits).toEqual(['0']);

        duringFn = () => {
          if (preempted) return;
          setTimeout(() => {
            preempted = true;
            // Preempt WITHOUT mutating extra before flushSync.
            flushSync(() => {
              setReadExtra(false);
              setTick(1);
            });
          });
        };

        startTransition(() => setReadExtra(true));
        await vi.waitFor(() => expect(preempted).toBe(true));

        expect(commits).toEqual(['0', '0']);
        expect(log).toEqual(['s1:0']);
        expect(container.querySelector('[data-testid="reader"]')?.textContent).toBe('0');
        expect(count.subs.size).toBe(1);
        expect(extra.subs.size).toBe(0);

        const rendersAfterFlush = renders.ConcurrentReader!;
        extra.set(1);
        await new Promise((r) => setTimeout(r, 30));
        expect(renders.ConcurrentReader).toBe(rendersAfterFlush);
      } finally {
        root.unmount();
      }
    });
  });

  test('#12(c): thrown-away new useModuleFunction / useStandIn call does not mutate store.calls / store.shown', async () => {
    const fnA = () => count.get();
    const fnB = () => extra.get();
    const boxA = {
      get val() {
        return count.get();
      },
      read() {
        return count.get();
      },
    };
    const boxB = {
      get val() {
        return extra.get();
      },
      read() {
        return extra.get();
      },
    };

    let capturedStore: NonNullable<ReturnType<typeof useRuneScope>['store']> | undefined;
    const StagedScopeReader = withRunes(function StagedScopeReader({ useAlt }: { useAlt: boolean }) {
      const scope = useRuneScope();
      capturedStore = scope.store;
      const fnHandle = useModuleFunction(scope, useAlt ? fnB : fnA);
      const standHandle = useModuleRune(scope, useAlt ? boxB : boxA);
      const sharedMethodHandle = useModuleFunction(scope, useAlt ? boxA.read : fnA);
      const val = useAlt
        ? (fnHandle.get() as () => number)() +
          (standHandle.get() as typeof boxB).val +
          (sharedMethodHandle.get() as () => number)()
        : (fnHandle.get() as () => number)() + (standHandle.get() as typeof boxA).val;
      return <span data-testid="staged-scope">{val}</span>;
    });

    await withoutAct(async () => {
      const container = document.createElement('div');
      const root = createRoot(container);
      let setUseAlt!: (v: boolean) => void;
      let setTick!: (v: number) => void;
      const log: string[] = [];
      let preempted = false;
      let duringFn: (() => void) | undefined;
      let inFlightCheck:
        | { hasFnB: boolean; hasBoxBRead: boolean; hasBoxB: boolean; boxAReadHandle: unknown }
        | undefined;

      function App() {
        const [useAlt, setA] = useState(false);
        const [tick, setT] = useState(0);
        setUseAlt = setA;
        setTick = setT;
        return (
          <>
            <StagedScopeReader useAlt={useAlt} />
            {useAlt && <Slow name="s1" log={log} during={duringFn} />}
            {useAlt && <Slow name="s2" log={log} />}
            <span>{tick}</span>
          </>
        );
      }

      try {
        flushSync(() => root.render(<App />));
        const store = capturedStore!;
        expect(store.calls.has(fnA)).toBe(true);
        expect(store.calls.has(boxA.read)).toBe(true);
        expect(store.calls.get(boxA.read)!.handle).toBeNull();
        expect(store.shown.has(boxA)).toBe(true);

        duringFn = () => {
          if (preempted) return;
          setTimeout(() => {
            preempted = true;
            inFlightCheck = {
              hasFnB: store.calls.has(fnB),
              hasBoxBRead: store.calls.has(boxB.read),
              hasBoxB: store.shown.has(boxB),
              boxAReadHandle: store.calls.get(boxA.read)?.handle ?? null,
            };
            flushSync(() => {
              setUseAlt(false);
              setTick(1);
            });
          });
        };

        startTransition(() => setUseAlt(true));
        await vi.waitFor(() => expect(preempted).toBe(true));

        expect(log).toEqual(['s1:0']);
        expect(inFlightCheck).toEqual({
          hasFnB: false,
          hasBoxBRead: false,
          hasBoxB: false,
          boxAReadHandle: null,
        });
        expect(store.calls.has(fnB)).toBe(false);
        expect(store.calls.has(boxB.read)).toBe(false);
        expect(store.shown.has(boxB)).toBe(false);
        expect(store.calls.get(boxA.read)?.handle).toBeNull();
        expect(extra.subs.size).toBe(0);
        // `store` (from `fnA`) and `viewOf(boxA)` (from `boxA.val` getter) both subscribe to `count`.
        expect(count.subs.size).toBe(2);
      } finally {
        root.unmount();
      }
    });
  });

  test('#12(c): branch switching prunes old dep and 0-dep constant branch prunes extra', () => {
    const { rerender } = render(<BranchFn mode="count" />);
    expect(screen.getByTestId('branch').textContent).toBe('0');
    expect(count.subs.size).toBe(1);
    expect(extra.subs.size).toBe(0);

    // Switch count -> extra: count must be pruned.
    rerender(<BranchFn mode="extra" />);
    expect(count.subs.size).toBe(0);
    expect(extra.subs.size).toBe(1);
    const afterCountSwitch = renders.BranchFn!;
    act(() => count.set(10));
    expect(renders.BranchFn).toBe(afterCountSwitch);

    // Switch extra -> 0-dep constant branch: extra must be pruned.
    rerender(<BranchFn mode="const" />);
    expect(screen.getByTestId('branch').textContent).toBe('99');
    expect(count.subs.size).toBe(0);
    expect(extra.subs.size).toBe(0);
    const afterConstSwitch = renders.BranchFn!;
    act(() => extra.set(20));
    expect(renders.BranchFn).toBe(afterConstSwitch);
  });

  test('#12(c): direct read outside fn stays subscribed when fn switches away', () => {
    const { rerender } = render(<DirectAndBranchFn mode="box" />);
    expect(screen.getByTestId('direct-branch').textContent).toBe('0:0');
    const propSignal = keySources(boxState, ['n'])![0]!;
    expect(propSignal.subs.size).toBe(1);
    expect(extra.subs.size).toBe(0);

    rerender(<DirectAndBranchFn mode="extra" />);
    expect(propSignal.subs.size).toBe(1);
    expect(extra.subs.size).toBe(1);

    rerender(<DirectAndBranchFn mode="const" />);
    expect(screen.getByTestId('direct-branch').textContent).toBe('0:99');
    expect(propSignal.subs.size).toBe(1);
    expect(extra.subs.size).toBe(0);

    const beforeExtra = renders.DirectAndBranchFn!;
    act(() => extra.set(5));
    expect(renders.DirectAndBranchFn).toBe(beforeExtra);

    act(() => {
      boxState.n = 7;
    });
    expect(screen.getByTestId('direct-branch').textContent).toBe('7:99');
  });

  test('#12(c): React Compiler skipped call preserves calls.read', () => {
    const { rerender } = render(<CompilerSkippedFn tick={0} />);
    expect(screen.getByTestId('skipped').textContent).toBe('0:0');
    expect(extra.subs.size).toBe(1);
    expect(skippedCallReads).toBe(1);

    rerender(<CompilerSkippedFn tick={1} />);
    expect(screen.getByTestId('skipped').textContent).toBe('1:0');
    expect(extra.subs.size).toBe(1);
    if (inject('compiler')) {
      expect(skippedCallReads).toBe(1);
    }

    act(() => extra.set(42));
    expect(screen.getByTestId('skipped').textContent).toBe('1:42');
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
