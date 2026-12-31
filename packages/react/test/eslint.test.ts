// The rules of @re-runes/react/eslint, on the TypeScript and JSX that users write.
import * as parser from '@typescript-eslint/parser';
import { Linter } from 'eslint';
import { describe, expect, test } from 'vitest';
import reRunes from '../src/eslint';

const HEAD = `import { $derived, $state, useFactory } from '@re-runes/react';
import { ReactiveSet } from '@re-runes/react/reactivity';
import { createQuery } from '@re-runes/react/query';
import { keyed, pages, persisted, searchParam, entryState, resource } from '@re-runes/react/reactivity';
import * as reactivity from '@re-runes/react/reactivity';
import * as store from './cart.rune';
import { createContextStore } from '@re-runes/react';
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
    ['an alias of a snapshot', list('{ const copy = todo; copy.done = true; }')],
    ['an alias of a part of a snapshot', list("{ const tags = todo.tags; tags.push('a'); }")],
    ['an alias of an alias', component('const items = cart.items;\nconst again = items;\nreturn <b onClick={() => again.push(1)} />;')],
    ['an alias in the body', component('const items = cart.items;\nconst alias = items;\nalias.sort();\nreturn <b />;')],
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
    ['a copy of a snapshot', list('{ const copy = { ...todo }; copy.done = true; }')],
    ['an alias of state itself, in a handler', component('return <b onClick={() => { const items = cart.items; const alias = items; alias.push(1); }} />;')],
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
    ['persisted', component("const saved = persisted('a', 1);")],
    ['searchParam', component("const page = searchParam('page');")],
    ['entryState', component("const note = entryState('n', '');")],
    ['pages', component('const list = pages(ask, { next });')],
    ['keyed', component('const of = keyed((id) => resource(() => id, ask));')],
    ['resource', component('const todos = resource(() => 1, (id) => fetchTodos(id));')],
    ['createContextStore', component('const [Provider, useStore] = createContextStore(() => 1);')],
    ['a call through a namespace', component("const saved = reactivity.persisted('a', 1);")],
    ['a class through a namespace', component('const ids = new reactivity.ReactiveSet();')],
    ['a factory of a rune file through a namespace', component('const counter = store.createCounter();')],
    ['a class of a rune file through a namespace', component('const todo = new store.Todo();')],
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
    ['persisted at module level', "export const saved = persisted('a', 1);"],
    ['an async component, which is a Server Component', "export default async function Page() {\n  const todos = resource(() => 1, (id) => fetchTodos(id));\n  await todos.load();\n  return <b />;\n}"],
    ['a resource at module level', 'export const todos = resource(() => 1, (id) => fetchTodos(id));'],
    ['a resource in useFactory', component('const todos = useFactory(() => resource(() => 1, (id) => fetchTodos(id)));')],
    ['a member of a family', `import { userOf } from './users.rune';\n${component('const user = userOf.of(1);\nuserOf.get(2);')}`],
    ['persisted in useFactory', component("const saved = useFactory(() => persisted('a', 1));")],
    ['a context store at module level', 'export const [Provider, useStore] = createContextStore(() => 1);'],
    ['a namespace of something else', component('const date = Intl.DateTimeFormat();\nconst x = new Intl.Collator();')],
    ['a route handler', 'export async function GET() {\n  const todo = new Todo();\n  return Response.json(createCounter());\n}'],
    ['every method of a route handler', "export async function POST() { return Response.json(persisted('a', 1)); }\nexport const DELETE = async () => createCounter();\nexport function PATCH() { return new Todo(); }"],
  ])('allows %s', (_, code) => {
    expect(complaints(code)).toEqual([]);
  });
});

describe('what is still reported next to route handlers', () => {
  test('a component named like a word that starts with a method name', () => {
    expect(complaints('export function GETTER() { const todo = new Todo(); return todo; }')).toEqual(['no-factory-in-render']);
    expect(complaints('export function Post() { const todo = new Todo(); return todo; }')).toEqual(['no-factory-in-render']);
  });
});

describe('imports from modules named like Object.prototype members', () => {
  test.each(['toString', 'constructor', 'hasOwnProperty', '__proto__'])('%s does not crash', (name) => {
    const messages = new Linter().verify(
      `import { make } from '${name}';\nexport function App() { const x = make(); return x; }\n`,
      [
        reRunes.configs.recommended,
        { files: ['**/*.tsx'], languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } } },
      ],
      'a.tsx',
    );
    for (const message of messages) expect(message.fatal, message.message).toBeFalsy();
  });
});

test('a name of `@re-runes/core/runes/reactivity` is known, under its own name or another', () => {
  const code = (from: string) => `import { persisted as kept } from '${from}/reactivity';\n${component("const theme = kept('theme', 'light');\nreturn <b>{theme.current}</b>;")}`;
  expect(complaints(code('@re-runes/core/runes'))).toEqual(complaints(code('@re-runes/react')));
  expect(complaints(code('@re-runes/core/runes'))).not.toEqual([]);
});
