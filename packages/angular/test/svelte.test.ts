// Behaviour that Svelte's rune samples check (sveltejs/svelte,
// packages/svelte/tests/runtime-runes/samples), ported to Angular: the same samples and the
// same steps as the React and Vue ports. Each test is named after its sample. A sample's
// component is a view (test/sources/svelte.ts): the text of each node and the handler of
// each button, read through a `computed`.
//
// Not ported, as in the other ports: `bind:` samples, Svelte's warnings, `SvelteMap` with
// promises, and destructured deriveds (a compile error here). Changed, as there:
// derived-read-outside-reaction uses a getter in `Item`; proxy-nested nests the state at
// module level; state-snapshot takes its snapshot once; class-state-effect makes its
// instance under `$effect.root`; class-state-public-private names its private field `#secret`.
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, expect, test } from 'vitest';
import * as s from './sources/svelte';

const inContext = <T>(fn: () => T): T => TestBed.runInInjectionContext(fn);
const tick = () => TestBed.inject(ApplicationRef).tick();
type View = ReturnType<typeof s.view>;
const click = (v: View, name: string | RegExp) => {
  const i = v.buttons().findIndex((b) => (typeof name === 'string' ? b === name : name.test(b)));
  if (i < 0) throw new Error(`no button ${String(name)} in ${v.buttons().join('|')}`);
  v.click(i);
  tick();
};
const clickAt = (v: View, i: number) => {
  v.click(i);
  tick();
};

beforeEach(() => {
  s.log.length = 0;
});

test('proxy', () => {
  const v = inContext(s.proxyState);
  expect(v.buttons()).toEqual(['clicks: 0']);
  click(v, /clicks/);
  expect(v.buttons()).toEqual(['clicks: 1']);
});

test('proxy-array', () => {
  const v = inContext(s.proxyArray);
  expect(v.text()).toBe('1 + 2 + 3 = 6clearreverse123array[1]: 2');
  click(v, /=/);
  expect(v.text()).toBe('1 + 2 + 3 + 4 = 10clearreverse1234array[1]: 2');
  click(v, 'reverse');
  expect(v.text()).toBe('4 + 3 + 2 + 1 = 10clearreverse4321array[1]: 3');
  click(v, 'clear');
  expect(v.text()).toBe('4 = 4clearreverse4array[1]: ');
});

test('proxy-cyclical', () => {
  const v = inContext(s.proxyCyclical);
  expect(v.buttons()).toEqual(['hello!']);
  click(v, /hello/);
  expect(v.buttons()).toEqual(['goodbye!']);
});

test('proxy-cyclical, with an object that holds itself given to $state', () => {
  const v = inContext(s.proxyCyclicalRaw);
  expect(v.buttons()).toEqual(['hello!']);
  click(v, /hello/);
  expect(v.buttons()).toEqual(['goodbye!']);
});

test('proxy-deep', () => {
  const v = inContext(s.proxyDeep);
  expect(v.buttons()).toEqual(['1', 'double']);
  click(v, '1');
  expect(v.buttons()).toEqual(['2', 'double']);
  click(v, 'double');
  expect(v.buttons()).toEqual(['4', 'double']);
  click(v, '4');
  expect(v.buttons()).toEqual(['5', 'double']);
});

test('proxy-nested', () => {
  const v = inContext(s.proxyNested);
  expect(v.buttons()).toEqual(['clicks: 0']);
  click(v, /clicks/);
  expect(v.buttons()).toEqual(['clicks: 1']);
});

test('proxy-not-shared: two $state of one object do not share', () => {
  const v = inContext(s.proxyNotShared);
  clickAt(v, 0);
  expect(v.buttons()).toEqual(['1', '0']);
  clickAt(v, 1);
  expect(v.buttons()).toEqual(['1', '1']);
});

test('state-delete-property', () => {
  const v = inContext(s.stateDeleteProperty);
  expect(v.text()).toBe('setdeletea,b,c{"a":1,"b":2,"c":3}');
  click(v, 'set');
  expect(v.text()).toBe('setdeletea,b,c{"a":1,"b":2,"c":3}');
  click(v, 'delete');
  expect(v.text()).toBe('setdeletea,c{"a":1,"c":3}');
});

test('state-undefined', () => {
  const v = inContext(s.stateUndefined);
  expect(v.buttons()).toEqual(['']);
  clickAt(v, 0);
  expect(v.buttons()).toEqual(['foo']);
});

test('state-snapshot', () => {
  const v = inContext(s.stateSnapshot);
  expect(v.start).toBe('[{"a":0}]');
  expect(v.buttons()).toEqual(['[{"a":0}]']);
  clickAt(v, 0);
  // The snapshot taken at the start does not change.
  expect(v.start).toBe('[{"a":0}]');
  expect(v.buttons()).toEqual(['[{"a":0},{"a":1}]']);
});

test('state-update: ++ and += give the value', () => {
  expect(s.updates).toEqual([1, 1, 1, 1, 4, 4]);
});

test('state-snapshot-array-holes', () => {
  expect(s.holeChecks).toEqual([false, true]);
});

test('state-snapshot-date', () => {
  expect(s.datedLive.a instanceof Date).toBe(true);
  expect(s.datedSnapshot.a instanceof Date).toBe(true);
});

test('derived-cascade', () => {
  const v = inContext(s.derivedCascade);
  expect(v.buttons()).toEqual(['00']);
  click(v, '00');
  expect(v.buttons()).toEqual(['01']);
});

test('derived-cleanup-old-value', () => {
  const v = inContext(s.derivedCleanupOldValue);
  tick();
  click(v, 'increment');
  click(v, 'increment');
  click(v, 'increment');
  expect(s.log).toEqual(['count: 1', 'squared: 4', 'count: 2', 'squared: 9', 'count: 3', 'squared: 16', 'count: 4']);
});

test('derived-dependencies (with a key read instead of a destructuring)', () => {
  const v = inContext(s.derivedDependencies);
  expect(v.text()).toBe('John DoeBodyhideshow');
  click(v, 'hide');
  expect(v.text()).toBe('hideshow');
  click(v, 'show');
  expect(v.text()).toBe('John DoeBodyhideshow');
});

test('derived-dependencies-2', () => {
  const v = inContext(s.derivedDependencies2);
  expect(v.text()).toBe('toggle atoggle btrue/true/true');
  click(v, 'toggle a');
  expect(v.text()).toBe('toggle atoggle bfalse/true/true');
  click(v, 'toggle b');
  expect(v.text()).toBe('toggle atoggle b');
  click(v, 'toggle b');
  expect(v.text()).toBe('toggle atoggle bfalse/true/true');
});

test('derived-disconnect', () => {
  const v = inContext(s.derivedDisconnect);
  for (const letter of ['a', 'b', 'c', 'd']) {
    click(v, letter);
    expect(v.name()).toBe(`Name: ${letter}`);
  }
  // Hidden, and shown again: the derived follows the id as it was left.
  click(v, 'Show / Hide');
  expect(v.name()).toBe('');
  click(v, 'Show / Hide');
  expect(v.name()).toBe('Name: d');
  click(v, 'a');
  expect(v.name()).toBe('Name: a');
});

test('derived-stale-value', () => {
  const v = inContext(s.derivedStaleValue);
  tick();
  for (let i = 0; i < 4; i++) clickAt(v, 0);
  expect(s.log).toEqual([0, 2, 4]);
});

test('derived-write-read-write-read', () => {
  const v = inContext(s.derivedWriteReadWriteRead);
  expect(v.buttons()).toEqual(['1']);
  clickAt(v, 0);
  expect(v.buttons()).toEqual(['0']);
});

test('derived-direct', () => {
  const v = inContext(s.derivedDirect);
  expect(v.buttons()).toEqual(['0']);
  click(v, '0');
  expect(v.buttons()).toEqual(['2']);
});

test('derived-fn', () => {
  const v = inContext(s.derivedFn);
  expect(v.buttons()).toEqual(['0']);
  click(v, '0');
  expect(v.buttons()).toEqual(['2']);
});

test('derived-proxy: a derived object with a getter and a setter', () => {
  const v = inContext(s.derivedProxy);
  expect(v.buttons()).toEqual(['0 / 0', '0 / 0']);
  clickAt(v, 0);
  expect(v.buttons()).toEqual(['1 / 2', '1 / 2']);
  clickAt(v, 1);
  expect(v.buttons()).toEqual(['2 / 4', '2 / 4']);
});

test('derived-read-outside-reaction', () => {
  const v = inContext(s.derivedReadOutsideReaction);
  expect(v.text()).toBe('+1add number1, 2, 3');
  click(v, '+1');
  expect(v.text()).toBe('+1add number2, 4, 6');
  click(v, 'add number');
  expect(v.text()).toBe('+1add number2, 4, 6, 8');
  click(v, '+1');
  expect(v.text()).toBe('+1add number3, 6, 9, 12');
  expect(s.numbers).toHaveLength(4);
});

test('class-state', () => {
  s.counter.count = 0;
  const v = inContext(s.classCounter);
  expect(v.buttons()).toEqual(['0']);
  click(v, /\d/);
  expect(v.buttons()).toEqual(['1']);
  click(v, /\d/);
  expect(v.buttons()).toEqual(['2']);
});

test('class-state-increment', () => {
  s.counter.count = 1;
  const v = inContext(s.classMultiply);
  expect(v.buttons()).toEqual(['1']);
  click(v, /\d/);
  expect(v.buttons()).toEqual(['2']);
  click(v, /\d/);
  expect(v.buttons()).toEqual(['4']);
});

test('class-state-derived', () => {
  s.doubler.count = 0;
  const v = inContext(s.classDerived);
  expect(v.text()).toBe('0doubled: 0');
  click(v, /^\d+$/);
  expect(v.text()).toBe('1doubled: 2');
  click(v, /^\d+$/);
  expect(v.text()).toBe('2doubled: 4');
});

test('class-state-proxy: a field holding an object is deep', () => {
  s.boxed.count = { count: 0 };
  const v = inContext(s.classProxy);
  expect(v.buttons()).toEqual(['0']);
  click(v, /\d/);
  click(v, /\d/);
  expect(v.buttons()).toEqual(['2']);
});

test('class-private-state', () => {
  s.privateCounter.count = 0;
  const v = inContext(s.classPrivate);
  click(v, /\d/);
  click(v, /\d/);
  expect(v.buttons()).toEqual(['2']);
});

test('class-state-public-private', () => {
  s.both.count = 0;
  const v = inContext(s.classPublicPrivate);
  clickAt(v, 0);
  expect(v.buttons()).toEqual(['1', '0']);
  clickAt(v, 1);
  expect(v.buttons()).toEqual(['1', '1']);
});

test('class-state-deep-update', () => {
  const v = inContext(s.classDeepUpdate);
  expect(v.buttons()).toEqual(['0 / 0', '0 / 0']);
  clickAt(v, 0);
  expect(v.buttons()).toEqual(['1 / 0', '1 / 0']);
  clickAt(v, 1);
  expect(v.buttons()).toEqual(['2 / 1', '2 / 1']);
  expect(s.deep.container.count).toBe(2);
});

test('class-state-constructor', () => {
  const v = inContext(s.classConstructor);
  expect(v.buttons()).toEqual([String(s.assigned.doubled)]);
  const before = s.assigned.doubled;
  click(v, /\d/);
  expect(v.buttons()).toEqual([String(before + 2)]);
  click(v, /\d/);
  expect(v.buttons()).toEqual([String(before + 4)]);
});

// Effects of an `$effect.root` run in a microtask, so two writes in one tick are one run:
// each write waits for the run before it. The first run is also in a microtask, so it sees
// the 10 that the constructor set, and there is no run with 0 (React and Vue log 0 first).
test('class-state-effect: an $effect.pre made in the constructor', async () => {
  s.effectLog.length = 0;
  const [instance, dispose] = inContext(() => s.makeWithEffect(10));
  await Promise.resolve();
  instance.count++;
  await Promise.resolve();
  instance.count++;
  await Promise.resolve();
  expect(s.effectLog).toEqual([10, 11, 12]);
  dispose();
});
