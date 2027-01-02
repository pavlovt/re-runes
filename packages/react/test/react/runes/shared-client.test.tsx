// What components that have not committed are given for a function is shared (R-1). These are the cases in which that
// must not show: whose call it is, and how long what was read is kept.
import { act, render, type RenderResult } from '@testing-library/react';
import { Suspense } from 'react';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, test } from 'vitest';
import type { Client, Kept } from '../sources/ports-client';
import { GivesFamily, GivesRender, LocalDoc, Nested, Query, Rows, TwoLater, WithHook, WithHookOfObject } from '../sources/shared-client';
import { family, perms, reset } from '../sources/shared-client.rune';

beforeEach(() => void reset());
setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc') as () => void;

const shown = (view: RenderResult) => Array.from(view.container.querySelectorAll('p'), (p) => p.textContent);

describe('every component whose call it may be follows what was read', () => {
  test.each([
    ['a component and its hook', WithHook],
    ['the same with an object', WithHookOfObject],
    ['a render prop, and the component that runs it', GivesRender],
    ['a component that gives a render prop to itself', Nested],
  ])('%s', (_, Component) => {
    const view = render(<Component a="a" b="b" />);
    expect(shown(view)).toEqual(['a0 b0']);
    for (const [key, next] of [['b', 'b1'], ['a', 'a1'], ['a', 'a2'], ['b', 'b2'], ['a', 'a3']] as const) {
      act(() => void (perms[key] = next));
      expect(shown(view)).toEqual([`${perms.a} ${perms.b}`]);
    }
  });

  test.each([WithHook, WithHookOfObject, GivesRender, Nested])('both with one argument (%o)', (Component) => {
    const view = render(<Component a="a" b="a" />);
    for (const next of ['a1', 'a2', 'a3']) {
      act(() => void (perms.a = next));
      expect(shown(view)).toEqual([`${next} ${next}`]);
    }
  });

  test('functions of one hook that run after it was called twice', () => {
    const view = render(<TwoLater a="a" b="b" />);
    for (const [key, next] of [['a', 'a1'], ['b', 'b1'], ['a', 'a2']] as const) {
      act(() => void (perms[key] = next));
      expect(shown(view)).toEqual([`${perms.a} ${perms.a} ${perms.b} ${perms.b}`]);
    }
  });
});

describe('a family that a shared function gives', () => {
  test('two components that mount together', async () => {
    const view = render(<><GivesFamily id="p1" /><GivesFamily id="p2" /></>);
    await act(async () => {});
    expect(shown(view)).toEqual(['data of p1', 'data of p2']);
  });

  test('one whose first mount was thrown away', async () => {
    await family.of('q1').load();
    let done = false;
    const promise = Promise.resolve().then(() => void (done = true));
    function Waits() {
      if (!done) throw promise;
      return null;
    }
    let view!: RenderResult;
    await act(async () => void (view = render(<Suspense><GivesFamily id="q1" /><Waits /></Suspense>)));
    expect(shown(view)).toEqual(['data of q1']);
    await act(async () => void family.get('q1')!.set('new'));
    expect(shown(view)).toEqual(['new']);
  });
});

test('what a mounted component reads later counts for the next one that mounts', () => {
  const cache = new WeakMap<Client, Map<string, string>>();
  const first = render(<Query id={null} cache={cache} />);
  first.rerender(<Query id="x" cache={cache} />);
  expect(shown(first)).toEqual(['answer for x0']);
  act(() => void (perms.x = 'x1'));
  expect(shown(first)).toEqual(['answer for x1']);
  expect(shown(render(<Query id="x" cache={cache} />))).toEqual(['answer for x1']);
});

test('the state of a component that is gone is not kept', async () => {
  const made: WeakRef<object>[] = [];
  const make = () => {
    const payload = { bytes: new Uint8Array(1000) };
    made.push(new WeakRef(payload));
    return payload;
  };
  for (let i = 0; i < 20; i++) render(<LocalDoc make={make} />).unmount();
  expect(made.length).toBeGreaterThanOrEqual(20);
  for (let i = 0; i < 10; i++) {
    await new Promise((done) => setTimeout(done, 5));
    gc();
  }
  // React keeps the last tree for a while.
  expect(made.filter((ref) => ref.deref()).length).toBeLessThanOrEqual(3);
});

test('many rows that suspend, each with its own address, ask once each', { timeout: 30_000 }, async () => {
  const urls = Array.from({ length: 1200 }, (_, i) => `row ${i}`);
  act(() => void urls.forEach((url) => (perms[url] = `of ${url}`)));
  const made: string[] = [];
  const kept: Kept = new Map();
  // `useThrown` stops after a few: count by address instead.
  Object.defineProperty(made, 'push', { value: (url: string) => void (made[made.length] = url) });
  let view!: RenderResult;
  await act(async () => void (view = render(<Rows urls={urls} kept={kept} made={made} />)));
  await act(async () => {});
  expect(shown(view).length).toBe(urls.length);
  expect(made.length).toBe(urls.length);
});
