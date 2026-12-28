// The types of the public API. `npm run typecheck` checks them; running the file
// does nothing, because runes only exist before they are compiled.
import { expectTypeOf, test } from 'vitest';
import { $derived, $effect, $state, untrack, useFactory } from '../src/index';
import * as server from '../src/index.server';
import { withRunes } from '../src/internal';
import * as internalServer from '../src/internal.server';
import { withReRunes } from '../src/next';
import forEsbuild from '../src/esbuild';
import forRollup from '../src/rollup';
import forRspack from '../src/rspack';
import forVite from '../src/vite';
import forWebpack from '../src/webpack';
import { queryOptions } from '@tanstack/react-query';
import { createMutation, createQuery } from '../src/query';
import { useSearchParam } from '../src/next-navigation';

function declarations() {
  let count = $state(0);
  expectTypeOf(count).toEqualTypeOf<number>();
  count = 1;

  const cart = $state({ items: [] as string[] });
  expectTypeOf(cart).toEqualTypeOf<{ items: string[] }>();

  expectTypeOf($state<string>()).toEqualTypeOf<string | undefined>();
  expectTypeOf($state<'a' | 'b'>('a')).toEqualTypeOf<'a' | 'b'>();
  // @ts-expect-error a value of another type
  $state<number>('one');

  expectTypeOf($state.raw([1])).toEqualTypeOf<number[]>();
  expectTypeOf($state.raw<Date>()).toEqualTypeOf<Date | undefined>();
  expectTypeOf($state.snapshot(cart)).toEqualTypeOf<{ items: string[] }>();

  expectTypeOf($derived(cart.items.length)).toEqualTypeOf<number>();
  expectTypeOf($derived.by(() => cart.items[0])).toEqualTypeOf<string | undefined>();
  // @ts-expect-error $derived.by takes a function
  $derived.by(1);

  expectTypeOf($effect(() => {})).toEqualTypeOf<void>();
  expectTypeOf($effect(() => () => {})).toEqualTypeOf<void>();
  expectTypeOf($effect.pre(() => {})).toEqualTypeOf<void>();
  expectTypeOf($effect.root(() => () => {})).toEqualTypeOf<() => void>();
  // @ts-expect-error an effect returns its cleanup or nothing
  $effect(() => 1);

  expectTypeOf(untrack(() => count)).toEqualTypeOf<number>();
  expectTypeOf(useFactory(() => ({ n: count }))).toEqualTypeOf<{ n: number }>();
  // @ts-expect-error a factory takes no arguments here: wrap it in a function
  useFactory((start: number) => start);
}

function classes() {
  class Todo {
    done = $state(false);
    label = $derived.by(() => (this.done ? 'done' : 'open'));
  }
  expectTypeOf<Todo['done']>().toEqualTypeOf<boolean>();
  expectTypeOf<Todo['label']>().toEqualTypeOf<string>();
}

function setup() {
  const config = withReRunes({ reactCompiler: true });
  expectTypeOf(config).toEqualTypeOf<{ reactCompiler: boolean }>();
  // @ts-expect-error a config object, not a function
  withReRunes('next.config.js');

  for (const plugin of [forVite, forRollup, forEsbuild, forWebpack, forRspack]) {
    expectTypeOf(plugin).toBeCallableWith();
  }
}

function queries() {
  const todos = createQuery(() => ({ queryKey: ['todos'], queryFn: () => Promise.resolve(['a']) }));
  expectTypeOf(todos.data).toEqualTypeOf<string[] | undefined>();
  if (todos.isSuccess) expectTypeOf(todos.data).toEqualTypeOf<string[]>();

  const count = createQuery(() => ({
    queryKey: ['todos'],
    queryFn: () => Promise.resolve(['a']),
    select: (data) => data.length,
  }));
  expectTypeOf(count.data).toEqualTypeOf<number | undefined>();

  // TanStack Query's own option factories fit.
  const shared = queryOptions({ queryKey: ['todo', 1], queryFn: () => Promise.resolve({ id: 1 }) });
  expectTypeOf(createQuery(() => shared).data).toEqualTypeOf<{ id: number } | undefined>();

  const add = createMutation(() => ({
    mutationFn: (todo: { title: string }) => Promise.resolve(todo.title.length),
    invalidates: (data, variables) => [['todos', data, variables.title]],
  }));
  add.mutate({ title: 'a' });
  expectTypeOf(add.mutateAsync({ title: 'a' })).toEqualTypeOf<Promise<number>>();
  // @ts-expect-error variables of another type
  add.mutate({ name: 'a' });

  const ping = createMutation(() => ({ mutationFn: () => Promise.resolve() }));
  ping.mutate();
}

test('type tests', () => {
  // Both builds of `@re-runes/react` have the same types.
  expectTypeOf(server.useFactory).toEqualTypeOf<typeof useFactory>();
  expectTypeOf(server.$state).toEqualTypeOf<typeof $state>();
  expectTypeOf([declarations, classes, setup, queries]).toBeArray();

  // withRunes preserves generic call signatures on both client and server builds.
  const genericClient = withRunes(function Generic<T>(props: { value: T }): T {
    return props.value;
  });
  const genericServer = internalServer.withRunes(function Generic<T>(props: { value: T }): T {
    return props.value;
  });
  expectTypeOf(genericClient({ value: 42 })).toEqualTypeOf<number>();
  expectTypeOf(genericClient({ value: 'ok' })).toEqualTypeOf<string>();
  expectTypeOf(genericServer({ value: 42 })).toEqualTypeOf<number>();
  expectTypeOf(genericServer({ value: 'ok' })).toEqualTypeOf<string>();

  function withThis(this: { a: number }, b: number) {
    return this.a + b;
  }
  const wrappedThis = withRunes(withThis);
  expectTypeOf(wrappedThis).toEqualTypeOf<typeof withThis>();
  const defaulted = withRunes((a = 1) => a);
  expectTypeOf(defaulted()).toEqualTypeOf<number>();
});

// Checked by the type check only.
export function NullDefault() {
  expectTypeOf(useSearchParam('q', { default: null }).current).toEqualTypeOf<string | null>();
}
