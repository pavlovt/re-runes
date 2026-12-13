// The effect hooks themselves, as generated code calls them.
import { act, render } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { state } from '@re-runes/core';
import { fresh, useEffectRune, usePreEffectRune } from '../../src/internal';

const { deferredCalls } = vi.hoisted(() => ({ deferredCalls: vi.fn() }));
vi.mock('@re-runes/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@re-runes/core')>();
  return {
    ...actual,
    deferred: (...args: Parameters<typeof actual.deferred>) => {
      deferredCalls();
      return actual.deferred(...args);
    },
  };
});

// Fast Refresh gives a component new code while its effects stay started, as a
// function that changes without its inputs changing does here.
test.each([
  ['useEffectRune', useEffectRune],
  ['usePreEffectRune', usePreEffectRune],
])('%s: the next run uses the function of the latest render', (_, useHook) => {
  const count = state(0);
  const lines: string[] = [];
  function Component({ version }: { version: string }) {
    useHook(() => void lines.push(`${version} ${count.get()}`), []);
    return null;
  }

  const { rerender } = render(<Component version="old" />);
  rerender(<Component version="new" />);
  expect(lines).toEqual(['old 0']);
  act(() => void count.set(1));
  expect(lines).toEqual(['old 0', 'new 1']);
});

test.each([
  ['useEffectRune', useEffectRune],
  ['usePreEffectRune', usePreEffectRune],
])('%s: allocates its deferred effect once across rerenders', (_, useHook) => {
  deferredCalls.mockClear();
  function Component({ n }: { n: number }) {
    useHook(() => {}, [n]);
    return null;
  }

  const { rerender } = render(<Component n={0} />);
  expect(deferredCalls).toHaveBeenCalledTimes(1);

  rerender(<Component n={1} />);
  rerender(<Component n={2} />);
  rerender(<Component n={3} />);
  expect(deferredCalls).toHaveBeenCalledTimes(1);
});

test('fresh RegExp inputs compare by source and flags', () => {
  const runs: string[] = [];
  function Component({ source, flags }: { source: string; flags: string }) {
    useEffectRune(() => {
      runs.push(`${source}/${flags}`);
      return () => runs.push('cleanup');
    }, [fresh(new RegExp(source, flags))]);
    return null;
  }

  const { rerender } = render(<Component source="foo" flags="gi" />);
  expect(runs).toEqual(['foo/gi']);

  rerender(<Component source="foo" flags="gi" />);
  expect(runs).toEqual(['foo/gi']);

  rerender(<Component source="foo" flags="g" />);
  expect(runs).toEqual(['foo/gi', 'cleanup', 'foo/g']);

  rerender(<Component source="bar" flags="g" />);
  expect(runs).toEqual(['foo/gi', 'cleanup', 'foo/g', 'cleanup', 'bar/g']);
});

test('fresh cyclic inputs compare structurally without failing on depth', () => {
  const makeCycle = (n: number) => {
    const node: { n: number; self?: unknown; set?: Set<unknown> } = { n };
    node.self = node;
    const set = new Set<unknown>();
    set.add(node);
    node.set = set;
    return node;
  };

  let starts = 0;
  function Component({ n }: { n: number }) {
    useEffectRune(() => {
      starts++;
    }, [fresh(makeCycle(n))]);
    return null;
  }

  const { rerender } = render(<Component n={1} />);
  expect(starts).toBe(1);

  rerender(<Component n={1} />);
  expect(starts).toBe(1);

  rerender(<Component n={2} />);
  expect(starts).toBe(2);
});
