// Behaviour that Svelte's rune samples check (sveltejs/svelte,
// packages/svelte/tests/runtime-runes/samples, MIT), ported to React. Each test is
// named after its sample, which has the same components and the same steps. Run with
// and without React Compiler.
//
// Not ported, because they test Svelte's own DOM or compiler: `bind:` and `bind:this`
// samples (proxy-array-length, proxy-set-with-parent, class-state-raw), warnings that
// re-runes does not give (state-proxy-equality-mismatch: here `includes` and `indexOf`
// find the item, tested elsewhere; state-snapshot-uncloneable-ignored), samples of
// `SvelteMap` with promises (derived-map), and destructured deriveds (derived-destructure,
// a compile error here). Changed: derived-read-outside-reaction uses a getter in `Item`,
// since a `$derived` class field may not read state outside its object here.
// Also changed: proxy-nested nests the state at module level (a snapshot from render put
// into new state is a copy); proxy-cyclical builds its cycle at module level, since writing state while rendering is not allowed; state-snapshot
// takes its snapshot in the initial value of a `$state`, which is what runs once; and
// class-state-effect makes its instance under `$effect.root`, as an effect needs an owner.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import {
  ClassConstructor,
  ClassCounter,
  ClassDeepUpdate,
  ClassDerived,
  ClassMultiply,
  ClassPrivate,
  ClassProxy,
  ClassPublicPrivate,
  DerivedCascade,
  DerivedCleanupOldValue,
  DerivedDependencies,
  DerivedDependencies2,
  DerivedDirect,
  DerivedDisconnect,
  DerivedFn,
  DerivedProxy,
  DerivedReadOutsideReaction,
  DerivedStaleValue,
  DerivedWriteReadWriteRead,
  log,
  Proxy,
  ProxyArray,
  ProxyCyclical,
  ProxyCyclicalRaw,
  ProxyDeep,
  ProxyNested,
  ProxyNotShared,
  StateDeleteProperty,
  StateSnapshot,
  StateUndefined,
} from '../sources/svelte';
import {
  assigned,
  both,
  boxed,
  counter,
  datedLive,
  datedSnapshot,
  deep,
  doubler,
  effectLog,
  makeWithEffect,
  holeChecks,
  numbers,
  privateCounter,
  updates,
} from '../sources/svelte-store.rune';

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const buttons = () => screen.getAllByRole('button').map((b) => b.textContent);
const text = (container: HTMLElement) => container.textContent!.replace(/\s+/g, ' ').trim();

beforeEach(() => {
  log.length = 0;
});

test('proxy', () => {
  render(<Proxy />);
  expect(buttons()).toEqual(['clicks: 0']);
  click(/clicks/);
  expect(buttons()).toEqual(['clicks: 1']);
});

test('proxy-array', () => {
  const { container } = render(<ProxyArray />);
  expect(text(container)).toBe('1 + 2 + 3 = 6clearreverse123array[1]: 2');
  click(/=/);
  expect(text(container)).toBe('1 + 2 + 3 + 4 = 10clearreverse1234array[1]: 2');
  click('reverse');
  expect(text(container)).toBe('4 + 3 + 2 + 1 = 10clearreverse4321array[1]: 3');
  click('clear');
  expect(text(container)).toBe('4 = 4clearreverse4array[1]:');
});

test('proxy-cyclical', () => {
  render(<ProxyCyclical />);
  expect(buttons()).toEqual(['hello!']);
  click(/hello/);
  expect(buttons()).toEqual(['goodbye!']);
});

test('proxy-cyclical, with an object that holds itself given to $state', () => {
  render(<ProxyCyclicalRaw />);
  expect(buttons()).toEqual(['hello!']);
  click(/hello/);
  expect(buttons()).toEqual(['goodbye!']);
});

test('proxy-deep', () => {
  render(<ProxyDeep />);
  expect(buttons()).toEqual(['1', 'double']);
  click('1');
  expect(buttons()).toEqual(['2', 'double']);
  click('double');
  expect(buttons()).toEqual(['4', 'double']);
  click('4');
  expect(buttons()).toEqual(['5', 'double']);
});

test('proxy-nested', () => {
  render(<ProxyNested />);
  expect(buttons()).toEqual(['clicks: 0']);
  click(/clicks/);
  expect(buttons()).toEqual(['clicks: 1']);
});

test('proxy-not-shared: two $state of one object do not share', () => {
  render(<ProxyNotShared />);
  const [a, b] = screen.getAllByRole('button');
  fireEvent.click(a!);
  expect(buttons()).toEqual(['1', '0']);
  fireEvent.click(b!);
  expect(buttons()).toEqual(['1', '1']);
});

test('state-delete-property', () => {
  const { container } = render(<StateDeleteProperty />);
  expect(text(container)).toBe('setdeletea,b,c{"a":1,"b":2,"c":3}');
  click('set');
  expect(text(container)).toBe('setdeletea,b,c{"a":1,"b":2,"c":3}');
  click('delete');
  expect(text(container)).toBe('setdeletea,c{"a":1,"c":3}');
});

test('state-undefined', () => {
  render(<StateUndefined />);
  expect(buttons()).toEqual(['']);
  fireEvent.click(screen.getByRole('button'));
  expect(buttons()).toEqual(['foo']);
});

test('state-snapshot', () => {
  render(<StateSnapshot />);
  expect(screen.getByTestId('start').textContent).toBe('[{"a":0}]');
  expect(buttons()).toEqual(['[{"a":0}]']);
  fireEvent.click(screen.getByRole('button'));
  // The snapshot taken at the start does not change.
  expect(screen.getByTestId('start').textContent).toBe('[{"a":0}]');
  expect(buttons()).toEqual(['[{"a":0},{"a":1}]']);
});

test('state-update: ++ and += give the value', () => {
  expect(updates).toEqual([1, 1, 1, 1, 4, 4]);
});

test('state-snapshot-array-holes', () => {
  expect(holeChecks).toEqual([false, true]);
});

test('state-snapshot-date', () => {
  expect(datedLive.a instanceof Date).toBe(true);
  expect(datedSnapshot.a instanceof Date).toBe(true);
});

test('derived-cascade', () => {
  render(<DerivedCascade />);
  expect(buttons()).toEqual(['00']);
  click('00');
  expect(buttons()).toEqual(['01']);
});

test('derived-cleanup-old-value: a cleanup reads a derived as it is when it runs', () => {
  render(<DerivedCleanupOldValue />);
  click('increment');
  click('increment');
  click('increment');
  // Differs from Svelte, whose cleanup sees the derived as it was (1, 4, 9): there a
  // derived is brought up to date only when something reads it after the effect has
  // run again. Here a read always gives the current value.
  expect(log).toEqual(['count: 1', 'squared: 4', 'count: 2', 'squared: 9', 'count: 3', 'squared: 16', 'count: 4']);
});

test('derived-dependencies (with a key read instead of a destructuring)', () => {
  const { container } = render(<DerivedDependencies />);
  expect(text(container)).toBe('John DoeBodyhideshow');
  click('hide');
  expect(text(container)).toBe('hideshow');
  click('show');
  expect(text(container)).toBe('John DoeBodyhideshow');
});

test('derived-dependencies-2', () => {
  const { container } = render(<DerivedDependencies2 />);
  expect(text(container)).toBe('toggle atoggle btrue/true/true');
  click('toggle a');
  expect(text(container)).toBe('toggle atoggle bfalse/true/true');
  click('toggle b');
  expect(text(container)).toBe('toggle atoggle b');
  click('toggle b');
  expect(text(container)).toBe('toggle atoggle bfalse/true/true');
});

test('derived-disconnect', () => {
  const { container } = render(<DerivedDisconnect />);
  const name = () => container.querySelectorAll('div')[1]!.textContent;
  for (const [button, expected] of [['a', 'a'], ['b', 'b'], ['c', 'c'], ['d', 'd']] as const) {
    click(button);
    expect(name()).toBe(`Name: ${expected}`);
  }
  // Hidden, and shown again: the derived follows the id as it was left.
  click('Show / Hide');
  expect(container.textContent).not.toContain('Name:');
  click('Show / Hide');
  expect(name()).toBe('Name: d');
  click('a');
  expect(name()).toBe('Name: a');
});

test('derived-stale-value', () => {
  render(<DerivedStaleValue />);
  for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button'));
  expect(log).toEqual([0, 2, 4]);
});

test('derived-write-read-write-read', () => {
  render(<DerivedWriteReadWriteRead />);
  expect(buttons()).toEqual(['1']);
  fireEvent.click(screen.getByRole('button'));
  expect(buttons()).toEqual(['0']);
});

test('derived-direct', () => {
  render(<DerivedDirect />);
  expect(buttons()).toEqual(['0']);
  click('0');
  expect(buttons()).toEqual(['2']);
});

test('derived-fn', () => {
  render(<DerivedFn />);
  expect(buttons()).toEqual(['0']);
  click('0');
  expect(buttons()).toEqual(['2']);
});

test('derived-proxy: a derived object with a getter and a setter', () => {
  render(<DerivedProxy />);
  expect(buttons()).toEqual(['0 / 0', '0 / 0']);
  fireEvent.click(screen.getAllByRole('button')[0]!);
  expect(buttons()).toEqual(['1 / 2', '1 / 2']);
  fireEvent.click(screen.getAllByRole('button')[1]!);
  expect(buttons()).toEqual(['2 / 4', '2 / 4']);
});

test('derived-read-outside-reaction', () => {
  const { container } = render(<DerivedReadOutsideReaction />);
  expect(text(container)).toBe('+1add number1, 2, 3');
  click('+1');
  expect(text(container)).toBe('+1add number2, 4, 6');
  click('add number');
  expect(text(container)).toBe('+1add number2, 4, 6, 8');
  click('+1');
  expect(text(container)).toBe('+1add number3, 6, 9, 12');
  expect(numbers).toHaveLength(4);
});

test('class-state', () => {
  counter.count = 0;
  render(<ClassCounter />);
  expect(buttons()).toEqual(['0']);
  click(/\d/);
  expect(buttons()).toEqual(['1']);
  click(/\d/);
  expect(buttons()).toEqual(['2']);
});

test('class-state-increment', () => {
  counter.count = 1;
  render(<ClassMultiply />);
  expect(buttons()).toEqual(['1']);
  click(/\d/);
  expect(buttons()).toEqual(['2']);
  click(/\d/);
  expect(buttons()).toEqual(['4']);
});

test('class-state-derived', () => {
  doubler.count = 0;
  render(<ClassDerived />);
  expect(screen.getByText(/doubled/).textContent).toBe('doubled: 0');
  click(/^\d+$/);
  expect(screen.getByText(/doubled/).textContent).toBe('doubled: 2');
  click(/^\d+$/);
  expect(screen.getByText(/doubled/).textContent).toBe('doubled: 4');
});

test('class-state-proxy: a field holding an object is deep', () => {
  boxed.count = { count: 0 };
  render(<ClassProxy />);
  expect(buttons()).toEqual(['0']);
  click(/\d/);
  click(/\d/);
  expect(buttons()).toEqual(['2']);
});

test('class-private-state', () => {
  privateCounter.count = 0;
  render(<ClassPrivate />);
  click(/\d/);
  click(/\d/);
  expect(buttons()).toEqual(['2']);
});

test('class-state-public-private', () => {
  both.count = 0;
  render(<ClassPublicPrivate />);
  const [a, b] = screen.getAllByRole('button');
  fireEvent.click(a!);
  expect(buttons()).toEqual(['1', '0']);
  fireEvent.click(b!);
  expect(buttons()).toEqual(['1', '1']);
});

test('class-state-deep-update', () => {
  render(<ClassDeepUpdate />);
  const [a, b] = screen.getAllByRole('button');
  expect(buttons()).toEqual(['0 / 0', '0 / 0']);
  fireEvent.click(a!);
  expect(buttons()).toEqual(['1 / 0', '1 / 0']);
  fireEvent.click(b!);
  expect(buttons()).toEqual(['2 / 1', '2 / 1']);
  expect(deep.container.count).toBe(2);
});

test('class-state-constructor', () => {
  render(<ClassConstructor />);
  expect(buttons()).toEqual([String(assigned.doubled)]);
  const before = assigned.doubled;
  click(/\d/);
  expect(buttons()).toEqual([String(before + 2)]);
  click(/\d/);
  expect(buttons()).toEqual([String(before + 4)]);
});

test('class-state-effect: an $effect.pre made in the constructor', () => {
  effectLog.length = 0;
  const [instance, dispose] = makeWithEffect(10);
  instance.count++;
  instance.count++;
  expect(effectLog).toEqual([0, 10, 11, 12]);
  dispose();
});
