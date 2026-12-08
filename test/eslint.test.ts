// The rules of @re-runes/react/eslint, on the TypeScript and JSX that users write.
import * as parser from '@typescript-eslint/parser';
import { Linter } from 'eslint';
import { describe, expect, test } from 'vitest';
import reRunes from '../src/eslint';

const HEAD = `import { $derived, $state, useFactory } from '@re-runes/react';
import { ReactiveSet } from '@re-runes/react/reactivity';
import { createQuery } from '@re-runes/react/query';
import { cart, createCounter, getTotal, Todo, useCart, total } from './cart.rune';
import { format } from './format';
`;

/** The rules that complain about `code`, with the line each is on. */
function complaints(code: string): string[] {
  const messages = new Linter().verify(
    HEAD + code,
    [
      reRunes.configs.recommended,
      { files: ['**/*.tsx'], languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } } },
    ],
    'a.tsx',
  );
  for (const message of messages) expect(message.fatal, message.message).toBeFalsy();
  return messages.map((message) => message.ruleId!.replace('re-runes/', ''));
}

const component = (body: string) => `export function C({ other }: { other: any }) {\n${body}\n}`;
const list = (handler: string, source = 'todos') =>
  component(`const todos = $state<{ done: boolean; tags: string[] }[]>([]);
return <ul>{${source}.map((todo) => <li key="a" onClick={() => ${handler}}>{todo.done}</li>)}</ul>;`);

describe('no-snapshot-mutation', () => {
  test.each([
    ['a property of an item of a map', list('(todo.done = true)')],
    ['a push into an item', list("todo.tags.push('a')")],
    ['a delete', list('delete (todo as any).done')],
    ['an item of shared state', list('(todo.done = true)', 'cart.items')],
    ['an item of a filtered list', list('(todo.done = true)', 'todos.filter((t) => !t.done)')],
    ['a part taken in the body', component('const items = cart.items;\nreturn <b onClick={() => items.push(1)} />;')],
    ['a destructured part', component('const { items } = cart;\nreturn <b onClick={() => items.splice(0)} />;')],
    ['what find gave', component('const todos = $state([{ n: 1 }]);\nconst first = todos.find(Boolean)!;\nreturn <b onClick={() => first.n++} />;')],
    ['an item of a nested map', component('return <ul>{cart.groups.map((group) => group.items.map((item) => <li onClick={() => (item.n = 1)} />))}</ul>;')],
  ])('reports %s', (_, code) => {
    expect(complaints(code)).toEqual(['no-snapshot-mutation']);
  });

  test.each([
    ['writing the state itself', component('const todos = $state([{ n: 1 }]);\nreturn <b onClick={() => (todos[0]!.n = 2)} />;')],
    ['shared state itself', component('return <b onClick={() => cart.items.push(1)} />;')],
    ['by index', component('return <ul>{cart.items.map((_, i) => <li onClick={() => (cart.items[i].n = 1)} />)}</ul>;')],
    ['a prop', list('(todo.done = true)', 'other')],
    ['a part taken in a handler', component('return <b onClick={() => { const items = cart.items; items.push(1); }} />;')],
    ['a copy', component('return <b onClick={() => 1} />;\nconst sorted = [...cart.items];\nsorted.sort();')],
    ['a method of an item', list('(todo as any).toggle()')],
    ['code outside a component', 'export const clear = () => { const items = cart.items; items.splice(0); };'],
  ])('allows %s', (_, code) => {
    expect(complaints(code)).toEqual([]);
  });
});

describe('no-factory-in-render', () => {
  test.each([
    ['a factory', component('const counter = createCounter();')],
    ['a class', component('const todo = new Todo();')],
    ['a reactive built-in', component('const ids = new ReactiveSet();')],
    ['a query', component('const todos = createQuery(() => ({ queryKey: [1] }));')],
    ['in a useMemo', component('const todo = useMemo(() => new Todo(), []);')],
    ['in the initializer of a useState', component('const [c] = useState(() => createCounter());')],
    ['in a $derived', component('const todo = $derived(new Todo());')],
  ])('reports %s', (_, code) => {
    expect(complaints(code)).toEqual(['no-factory-in-render']);
  });

  test.each([
    ['useFactory', component('const counter = useFactory(createCounter);\nconst todo = useFactory(() => new Todo());')],
    ['a query in useFactory', component('const todos = useFactory(() => createQuery(() => ({ queryKey: [1] })));')],
    ['an initial value', component('const ids = $state(new ReactiveSet());')],
    ['a handler', component('return <b onClick={() => cart.items.push(new Todo())} />;')],
    ['module level', 'export const todo = new Todo();'],
    ['other classes', component('const date = new Date();')],
  ])('allows %s', (_, code) => {
    expect(complaints(code)).toEqual([]);
  });
});

describe('no-shared-call-in-render', () => {
  test.each([
    ['in the markup', component('return <p>{getTotal()}</p>;')],
    ['in the body', component('const n = getTotal();')],
    ['in a map', component('return [1].map(() => getTotal());')],
  ])('reports a call %s', (_, code) => {
    expect(complaints(code)).toEqual(['no-shared-call-in-render']);
  });

  test.each([
    ['in a $derived', component('const n = $derived(getTotal());\nconst m = $derived.by(() => getTotal());')],
    ['in a handler', component('return <b onClick={() => getTotal()} />;')],
    ['of a hook', component('const c = useCart();')],
    ['from a plain file', component('return <p>{format(total.value)}</p>;')],
  ])('allows one %s', (_, code) => {
    expect(complaints(code)).toEqual([]);
  });
});
