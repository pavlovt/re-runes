// Behaviour that Svelte's rune samples check (sveltejs/svelte,
// packages/svelte/tests/runtime-runes/samples, MIT), ported to Vue. Each test is named
// after its sample, which has the same components and the same steps; the same 32 samples
// as the React port (packages/react/test/react/runes/svelte.test.tsx), and the changes to
// them are the same.
//
// Not ported, because they test Svelte's own DOM or compiler: `bind:` and `bind:this`
// samples, warnings that re-runes does not give, samples of `SvelteMap` with promises, and
// destructured deriveds (a compile error here). Changed: derived-read-outside-reaction uses
// a getter in `Item`, since a `$derived` class field may not read state outside its object;
// proxy-nested nests the state at module level; state-snapshot takes its snapshot in the
// setup, which runs once; class-state-effect makes its instance under `$effect.root`, as
// an effect needs an owner; class-state-public-private names its private field `#secret`
// (a public rune field and a private field of one name are refused here, not in React).
// Components are render functions in svelte.rune.ts.
import { mount, type VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
import { beforeEach, expect, test } from 'vitest';
import * as s from './sources/svelte.rune';

const buttons = (w: VueWrapper) => w.findAll('button').map((b) => b.text());
const click = async (w: VueWrapper, name: string | RegExp) => {
  const b = w.findAll('button').find((b) => (typeof name === 'string' ? b.text() === name : name.test(b.text())));
  if (!b) throw new Error(`no button ${String(name)} in ${buttons(w).join('|')}`);
  await b.trigger('click');
  await nextTick();
};
const clickAt = async (w: VueWrapper, i: number) => {
  await w.findAll('button')[i]!.trigger('click');
  await nextTick();
};

beforeEach(() => {
  s.log.length = 0;
});

test('proxy', async () => {
  const w = mount(s.ProxyState);
  expect(buttons(w)).toEqual(['clicks: 0']);
  await click(w, /clicks/);
  expect(buttons(w)).toEqual(['clicks: 1']);
});

test('proxy-array', async () => {
  const w = mount(s.ProxyArray);
  expect(w.text()).toBe('1 + 2 + 3 = 6clearreverse123array[1]: 2');
  await click(w, /=/);
  expect(w.text()).toBe('1 + 2 + 3 + 4 = 10clearreverse1234array[1]: 2');
  await click(w, 'reverse');
  expect(w.text()).toBe('4 + 3 + 2 + 1 = 10clearreverse4321array[1]: 3');
  await click(w, 'clear');
  expect(w.text()).toBe('4 = 4clearreverse4array[1]:');
});

test('proxy-cyclical', async () => {
  const w = mount(s.ProxyCyclical);
  expect(buttons(w)).toEqual(['hello!']);
  await click(w, /hello/);
  expect(buttons(w)).toEqual(['goodbye!']);
});

test('proxy-cyclical, with an object that holds itself given to $state', async () => {
  const w = mount(s.ProxyCyclicalRaw);
  expect(buttons(w)).toEqual(['hello!']);
  await click(w, /hello/);
  expect(buttons(w)).toEqual(['goodbye!']);
});

test('proxy-deep', async () => {
  const w = mount(s.ProxyDeep);
  expect(buttons(w)).toEqual(['1', 'double']);
  await click(w, '1');
  expect(buttons(w)).toEqual(['2', 'double']);
  await click(w, 'double');
  expect(buttons(w)).toEqual(['4', 'double']);
  await click(w, '4');
  expect(buttons(w)).toEqual(['5', 'double']);
});

test('proxy-nested', async () => {
  const w = mount(s.ProxyNested);
  expect(buttons(w)).toEqual(['clicks: 0']);
  await click(w, /clicks/);
  expect(buttons(w)).toEqual(['clicks: 1']);
});

// Differs from Svelte and from React, where the two stay independent ('1', '0' after the
// first click): Vue's `reactive` gives one proxy for one object, so both `$state` are it.
test('proxy-not-shared: two $state of one object are one state (Vue)', async () => {
  const w = mount(s.ProxyNotShared);
  await clickAt(w, 0);
  expect(buttons(w)).toEqual(['1', '1']);
  await clickAt(w, 1);
  expect(buttons(w)).toEqual(['2', '2']);
});

test('state-delete-property', async () => {
  const w = mount(s.StateDeleteProperty);
  expect(w.text()).toBe('setdeletea,b,c{"a":1,"b":2,"c":3}');
  await click(w, 'set');
  expect(w.text()).toBe('setdeletea,b,c{"a":1,"b":2,"c":3}');
  await click(w, 'delete');
  expect(w.text()).toBe('setdeletea,c{"a":1,"c":3}');
});

test('state-undefined', async () => {
  const w = mount(s.StateUndefined);
  expect(buttons(w)).toEqual(['']);
  await clickAt(w, 0);
  expect(buttons(w)).toEqual(['foo']);
});

test('state-snapshot', async () => {
  const w = mount(s.StateSnapshot);
  expect(w.get('[data-testid=start]').text()).toBe('[{"a":0}]');
  expect(buttons(w)).toEqual(['[{"a":0}]']);
  await clickAt(w, 0);
  // The snapshot taken at the start does not change.
  expect(w.get('[data-testid=start]').text()).toBe('[{"a":0}]');
  expect(buttons(w)).toEqual(['[{"a":0},{"a":1}]']);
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

test('derived-cascade', async () => {
  const w = mount(s.DerivedCascade);
  expect(buttons(w)).toEqual(['00']);
  await click(w, '00');
  expect(buttons(w)).toEqual(['01']);
});

test('derived-cleanup-old-value', async () => {
  const w = mount(s.DerivedCleanupOldValue);
  await nextTick();
  await click(w, 'increment');
  await click(w, 'increment');
  await click(w, 'increment');
  expect(s.log).toEqual(['count: 1', 'squared: 4', 'count: 2', 'squared: 9', 'count: 3', 'squared: 16', 'count: 4']);
});

test('derived-dependencies (with a key read instead of a destructuring)', async () => {
  const w = mount(s.DerivedDependencies);
  expect(w.text()).toBe('John DoeBodyhideshow');
  await click(w, 'hide');
  expect(w.text()).toBe('hideshow');
  await click(w, 'show');
  expect(w.text()).toBe('John DoeBodyhideshow');
});

test('derived-dependencies-2', async () => {
  const w = mount(s.DerivedDependencies2);
  expect(w.text()).toBe('toggle atoggle btrue/true/true');
  await click(w, 'toggle a');
  expect(w.text()).toBe('toggle atoggle bfalse/true/true');
  await click(w, 'toggle b');
  expect(w.text()).toBe('toggle atoggle b');
  await click(w, 'toggle b');
  expect(w.text()).toBe('toggle atoggle bfalse/true/true');
});

test('derived-disconnect', async () => {
  const w = mount(s.DerivedDisconnect);
  const name = () => w.get('.name').text();
  for (const letter of ['a', 'b', 'c', 'd']) {
    await click(w, letter);
    expect(name()).toBe(`Name: ${letter}`);
  }
  // Hidden, and shown again: the derived follows the id as it was left.
  await click(w, 'Show / Hide');
  expect(w.text()).not.toContain('Name:');
  await click(w, 'Show / Hide');
  expect(name()).toBe('Name: d');
  await click(w, 'a');
  expect(name()).toBe('Name: a');
});

test('derived-stale-value', async () => {
  const w = mount(s.DerivedStaleValue);
  await nextTick();
  for (let i = 0; i < 4; i++) await clickAt(w, 0);
  expect(s.log).toEqual([0, 2, 4]);
});

test('derived-write-read-write-read', async () => {
  const w = mount(s.DerivedWriteReadWriteRead);
  expect(buttons(w)).toEqual(['1']);
  await clickAt(w, 0);
  expect(buttons(w)).toEqual(['0']);
});

test('derived-direct', async () => {
  const w = mount(s.DerivedDirect);
  expect(buttons(w)).toEqual(['0']);
  await click(w, '0');
  expect(buttons(w)).toEqual(['2']);
});

test('derived-fn', async () => {
  const w = mount(s.DerivedFn);
  expect(buttons(w)).toEqual(['0']);
  await click(w, '0');
  expect(buttons(w)).toEqual(['2']);
});

test('derived-proxy: a derived object with a getter and a setter', async () => {
  const w = mount(s.DerivedProxy);
  expect(buttons(w)).toEqual(['0 / 0', '0 / 0']);
  await clickAt(w, 0);
  expect(buttons(w)).toEqual(['1 / 2', '1 / 2']);
  await clickAt(w, 1);
  expect(buttons(w)).toEqual(['2 / 4', '2 / 4']);
});

test('derived-read-outside-reaction', async () => {
  const w = mount(s.DerivedReadOutsideReaction);
  expect(w.text()).toBe('+1add number1, 2, 3');
  await click(w, '+1');
  expect(w.text()).toBe('+1add number2, 4, 6');
  await click(w, 'add number');
  expect(w.text()).toBe('+1add number2, 4, 6, 8');
  await click(w, '+1');
  expect(w.text()).toBe('+1add number3, 6, 9, 12');
  expect(s.numbers).toHaveLength(4);
});

test('class-state', async () => {
  s.counter.count = 0;
  const w = mount(s.ClassCounter);
  expect(buttons(w)).toEqual(['0']);
  await click(w, /\d/);
  expect(buttons(w)).toEqual(['1']);
  await click(w, /\d/);
  expect(buttons(w)).toEqual(['2']);
});

test('class-state-increment', async () => {
  s.counter.count = 1;
  const w = mount(s.ClassMultiply);
  expect(buttons(w)).toEqual(['1']);
  await click(w, /\d/);
  expect(buttons(w)).toEqual(['2']);
  await click(w, /\d/);
  expect(buttons(w)).toEqual(['4']);
});

test('class-state-derived', async () => {
  s.doubler.count = 0;
  const w = mount(s.ClassDerived);
  expect(w.get('p').text()).toBe('doubled: 0');
  await click(w, /^\d+$/);
  expect(w.get('p').text()).toBe('doubled: 2');
  await click(w, /^\d+$/);
  expect(w.get('p').text()).toBe('doubled: 4');
});

test('class-state-proxy: a field holding an object is deep', async () => {
  s.boxed.count = { count: 0 };
  const w = mount(s.ClassProxy);
  expect(buttons(w)).toEqual(['0']);
  await click(w, /\d/);
  await click(w, /\d/);
  expect(buttons(w)).toEqual(['2']);
});

test('class-private-state', async () => {
  s.privateCounter.count = 0;
  const w = mount(s.ClassPrivate);
  await click(w, /\d/);
  await click(w, /\d/);
  expect(buttons(w)).toEqual(['2']);
});

test('class-state-public-private', async () => {
  s.both.count = 0;
  const w = mount(s.ClassPublicPrivate);
  await clickAt(w, 0);
  expect(buttons(w)).toEqual(['1', '0']);
  await clickAt(w, 1);
  expect(buttons(w)).toEqual(['1', '1']);
});

test('class-state-deep-update', async () => {
  const w = mount(s.ClassDeepUpdate);
  expect(buttons(w)).toEqual(['0 / 0', '0 / 0']);
  await clickAt(w, 0);
  expect(buttons(w)).toEqual(['1 / 0', '1 / 0']);
  await clickAt(w, 1);
  expect(buttons(w)).toEqual(['2 / 1', '2 / 1']);
  expect(s.deep.container.count).toBe(2);
});

test('class-state-constructor', async () => {
  const w = mount(s.ClassConstructor);
  expect(buttons(w)).toEqual([String(s.assigned.doubled)]);
  const before = s.assigned.doubled;
  await click(w, /\d/);
  expect(buttons(w)).toEqual([String(before + 2)]);
  await click(w, /\d/);
  expect(buttons(w)).toEqual([String(before + 4)]);
});

test('class-state-effect: an $effect.pre made in the constructor', async () => {
  s.effectLog.length = 0;
  const [instance, dispose] = s.makeWithEffect(10);
  // Vue runs a pre effect when its scheduler flushes, so the 10 of the constructor needs a
  // tick before the next write, or the two writes are one run.
  await nextTick();
  instance.count++;
  await nextTick();
  instance.count++;
  await nextTick();
  expect(s.effectLog).toEqual([0, 10, 11, 12]);
  dispose();
});
