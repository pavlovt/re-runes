import { bench, describe } from 'vitest';
import { batch, effect } from '../src/graph';
import { frozenSnapshot, proxy } from '../src/proxy';

interface DeepNode {
  n: number;
  child?: DeepNode;
}

function makeNested(depth: number): DeepNode {
  let node: DeepNode = { n: 0 };
  for (let i = 0; i < depth; i++) {
    node = { n: 0, child: node };
  }
  return node;
}

function descend(root: DeepNode, depth: number): DeepNode {
  let cur = root;
  for (let i = 0; i < depth; i++) cur = cur.child!;
  return cur;
}

describe('proxy hot paths', () => {
  const pShallow = proxy({ a: 0 });
  let iShallow = 0;
  bench('shallow primitive write (p.a = i)', () => {
    pShallow.a = ++iShallow;
  });

  const p1 = proxy(makeNested(1));
  const leaf1 = descend(p1, 1);
  let i1 = 0;
  bench('deep primitive write (depth 1)', () => {
    leaf1.n = ++i1;
  });

  const p3 = proxy(makeNested(3));
  const leaf3 = descend(p3, 3);
  let i3 = 0;
  bench('deep primitive write (depth 3)', () => {
    leaf3.n = ++i3;
  });

  const p6 = proxy(makeNested(6));
  const leaf6 = descend(p6, 6);
  let i6 = 0;
  bench('deep primitive write (depth 6)', () => {
    leaf6.n = ++i6;
  });

  const pSnap = proxy(makeNested(3));
  const leafSnap = descend(pSnap, 3);
  let iSnap = 0;
  let lastSnap: unknown;
  effect(() => {
    lastSnap = frozenSnapshot(pSnap);
  });
  bench('deep write (depth 3) with active frozenSnapshot effect', () => {
    leafSnap.n = ++iSnap;
    void lastSnap;
  });

  const pAssign = proxy<{ slot: { n: number } }>({ slot: { n: 0 } });
  const slotA = proxy({ n: 1 });
  const slotB = proxy({ n: 2 });
  let toggle = false;
  bench('proxy slot reassignment (link + unlink)', () => {
    toggle = !toggle;
    pAssign.slot = toggle ? slotA : slotB;
  });

  const shared = { s: 1 };
  const template = {
    a: { b: { c: { d: 1, e: 2 }, shared }, shared },
    f: { g: { h: 3 }, i: 4 },
  };
  let readSink = 0;
  bench('createProxy + deep read', () => {
    const p = proxy(template);
    readSink += p.a.b.c.d + p.a.b.c.e + p.a.shared.s + p.f.g.h + p.f.i;
    void readSink;
  });

  bench('10k dynamic key add + track + delete', () => {
    const p = proxy<Record<string, number>>({});
    batch(() => {
      for (let i = 0; i < 10_000; i++) p[`k${i}`] = i;
    });
    const stop = effect(() => {
      for (const k of Object.keys(p)) void p[k];
    });
    batch(() => {
      for (let i = 0; i < 10_000; i++) delete p[`k${i}`];
    });
    stop();
  });
});
