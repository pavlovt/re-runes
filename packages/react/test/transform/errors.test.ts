import { parse } from '@babel/parser';
import { describe, expect, test } from 'vitest';
import { RuneError, transform } from '../../src/transform';

const RUNES = `import { $derived, $effect, $state } from '@re-runes/react';\n`;
const inComponent = (body: string) => `${RUNES}export function C({ on }) {\n${body}\n}`;
const inModule = (body: string) => `${RUNES}${body}`;

/** [name, code, part of the message, the text the error points at, file name] */
type Case = [string, string, string, string, string?];

const cases: Case[] = [
  // Where a rune may be
  ['in a condition', inComponent('if (on) { let a = $state(0); }'), 'top level of the component', '$state(0)'],
  ['in a loop', inComponent('for (const x of on) { let a = $state(x); }'), 'top level of the component', '$state(x)'],
  ['after a return', inComponent('if (!on) return null;\nlet a = $state(0);'), 'cannot come after a return', '$state(0)'],
  ['in a function inside a component', inComponent('const make = () => { let a = $state(0); };'), 'not in a function inside it', '$state(0)'],
  ['in a nested component', `${RUNES}export function make() {\n  return function Row() { let a = $state(0); };\n}`, 'declared at the top level', '$state(0)', 'a.rune.tsx'],
  ['shared state in a nested component', `import { cart } from './cart.rune';
export function make() {
  return function Row() { return <b>{cart.n}</b>; };
}`, 'Row reads cart, which is shared state', 'cart.n}', 'a.tsx'],
  ['shared state in a component held by an object', `import { cart } from './cart.rune';
export const views = { Row: () => <b>{cart.n}</b> };`, 'Row reads cart', 'cart.n}', 'a.tsx'],
  ['module state in a component method', `${RUNES}const cart = $state({ n: 1 });
export const views = { Row() { return <b>{cart.n}</b>; } };`, 'Row reads cart', 'cart.n}', 'a.rune.tsx'],
  ['in an async component', `${RUNES}export async function Page() { let a = $state(0); }`, 'async component', '$state(0)', 'a.rune.tsx'],
  ['in a block of a module', inModule('if (true) { let a = $state(0); }'), 'top level of the module', '$state(0)', 'a.rune.ts'],

  ['in a class component', inModule('class A extends Component { render() { let a = $state(0); } }'), 'class components cannot use runes', '$state(0)', 'a.rune.tsx'],
  ['in a React.PureComponent', inModule('class A extends React.PureComponent { go() { let a = $state(0); } }'), 'class components cannot use runes', '$state(0)'],

  // Classes
  ['in a method', inModule('class A { go() { let a = $state(0); } }'), 'inside a class', '$state(0)', 'a.rune.ts'],
  ['in a function held by a field', inModule('class A { go = () => { const a = $derived(1); }; }'), 'inside a class', '$derived(1)', 'a.rune.ts'],
  ['a class outside a rune file', inModule('class A { done = $state(false); }'), 'rename store.ts to store.rune.ts', '$state(false)', 'store.ts'],
  ['a class inside a function', inModule('export function make() { class A { done = $state(false); } }'), 'top level of the module', '$state(false)', 'a.rune.ts'],
  ['a reactive Map in a plain field', `import { ReactiveMap } from '@re-runes/react/reactivity';\n${RUNES}export class A { done = $state(false); byId = new ReactiveMap(); }`, 'byId = $state(new ReactiveMap(…))', 'new ReactiveMap()', 'a.rune.ts'],
  ['a reactive Map wrapped in a type assertion', `import { ReactiveMap } from '@re-runes/react/reactivity';\n${RUNES}export class A { done = $state(false); byId = new ReactiveMap() as any; }`, 'byId = $state(new ReactiveMap(…))', 'new ReactiveMap()', 'a.rune.ts'],
  ['a reactive Set in a private field', `import { ReactiveSet } from '@re-runes/react/reactivity';\n${RUNES}export class A { done = $state(false); #tags = new ReactiveSet(); }`, '#tags = $state(new ReactiveSet(…))', 'new ReactiveSet()', 'a.rune.ts'],
  ['a field of a class component', inModule('class A extends Component { done = $state(0); }'), 'class components cannot use runes', '$state(0)', 'a.rune.tsx'],
  ['a static field', inModule('class A { static done = $state(0); }'), 'a static field cannot hold a rune', '$state(0)', 'a.rune.ts'],
  ['a computed field name', inModule('class A { [key] = $state(0); }'), 'plain name', '$state(0)', 'a.rune.ts'],
  ['a quoted field name', inModule("class A { 'a b' = $state(0); }"), 'plain name', '$state(0)', 'a.rune.ts'],
  ['a decorated field', inModule('class A { @log done = $state(0); }'), 'decorator', '$state(0)', 'a.rune.ts'],
  ['an accessor field', inModule('class A { accessor done = $state(0); }'), 'accessor field', '$state(0)', 'a.rune.ts'],
  ['a colliding parameter property and field', inModule('class A { done = $state(false); constructor(public done: boolean) {} }'), 'parameter property', '$state(false)', 'a.rune.ts'],
  ['a colliding parameter property assigned in constructor', inModule('class A { constructor(public done: boolean) { this.done = $state(done); } }'), 'parameter property', '$state(done)', 'a.rune.ts'],
  ['assigned in a method', inModule('class A { go() { this.a = $state(0); } }'), 'top level of the constructor', '$state(0)', 'a.rune.ts'],
  ['assigned in a condition', inModule('class A { constructor(x) { if (x) this.a = $state(0); } }'), 'top level of the constructor', '$state(0)', 'a.rune.ts'],
  ['assigned after a plain write', inModule('class A { constructor() { this.a = 1; this.a = $state(0); } }'), 'before anything else writes it', '$state(0)', 'a.rune.ts'],
  ['assigned over a field with a value', inModule('class A { a = 1; constructor() { this.a = $state(0); } }'), 'already has a value', '$state(0)', 'a.rune.ts'],
  ['a field declared twice', inModule('class A { a = $state(0); get a() { return 1; } }'), 'a is declared twice', '$state(0)', 'a.rune.ts'],
  ['destructuring into a private field', inModule('class A { #a = $state(0); go() { [this.#a] = [1]; } }'), 'assign to #a on its own', 'this.#a]', 'a.rune.ts'],
  ['adding to a field of a result', inModule('class A { #a = $state(0); go(f) { f().#a += 1; } }'), 'or a variable', 'f().#a', 'a.rune.ts'],
  ['$effect as a field value', inModule('class A { x = $effect(() => {}); }'), 'statement of its own', '$effect(()', 'a.rune.ts'],
  ['a $derived field reading module state', inModule('let total = $state(1);\nclass A { d = $derived(total + 1); }'), 'cannot read total', 'total + 1', 'a.rune.ts'],
  ['a $derived field reading shared state', inModule("import { cart } from './cart.rune';\nclass A { d = $derived.by(() => cart.items.length); }"), 'cannot read cart', 'cart.items', 'a.rune.ts'],
  ['a $derived field reading a window value', inModule("import { innerWidth } from '@re-runes/react/reactivity/window';\nclass A { d = $derived(innerWidth.current * 2); }"), 'cannot read innerWidth', 'innerWidth.current', 'a.rune.ts'],

  // What it may initialize
  ['as an argument', inComponent('on($state(0));'), 'variable of its own', '$state(0)'],
  ['with destructuring', inComponent('const { a } = $state({ a: 1 });'), 'variable of its own', '$state({'],
  ['with var', inComponent('var a = $state(0);'), 'variable of its own', '$state(0)'],
  ['without a call', inComponent('const make = $state;'), 'can only be called', '$state;'],
  ['by an unknown name', inComponent('const a = $state.frozen(0);'), 'unknown rune $state.frozen', '$state.frozen'],
  ['$derived without an expression', inComponent('const a = $derived();'), '$derived needs an expression', '$derived()'],
  ['a namespace import', `import * as R from '@re-runes/react';\n`, 'import the runes by name', '* as R'],

  // Effects
  ['$effect in a condition', inComponent('if (on) $effect(() => on());'), 'top level of the component', '$effect(()'],
  ['$effect after a return', inComponent('if (!on) return null;\n$effect(() => on());'), 'cannot come after a return', '$effect(()'],
  ['$effect in a handler', inComponent('const go = () => { $effect(() => on()); };'), 'not in a function inside it', '$effect(()'],
  ['$effect at module level', inModule('$effect(() => {});'), '$effect.root(', '$effect(()', 'a.rune.ts'],
  ['$effect used as a value', inComponent('const stop = $effect(() => {});'), 'statement of its own', '$effect(()'],
  ['$effect without a function', inComponent('$effect();'), '$effect needs a function', '$effect()'],
  ['an unknown effect rune', inComponent('$effect.later(on);'), 'unknown rune $effect.later', '$effect.later'],
  ['$effect.root while rendering', inComponent('const stop = $effect.root(() => {});'), 'use $effect', '$effect.root('],
  ['an effect input declared later', inComponent('$effect(() => on(late));\nconst late = on.x;'), 'move the $effect below late', '$effect(()'],
  ['$effect in a helper elsewhere', inModule('export function watch() { $effect(() => {}); }'), 'rename store.ts to store.rune.ts', '$effect(()', 'store.ts'],
  ['$effect.root elsewhere', inModule('$effect.root(() => {});'), 'rename store.ts to store.rune.ts', '$effect.root(', 'store.ts'],
  ['$effect in a class component', inModule('class A extends Component { go() { $effect(() => {}); } }'), 'class components cannot use runes', '$effect(()', 'a.rune.tsx'],

  // Shared state belongs in rune files
  ['module state elsewhere', inModule('const a = $state(0);'), 'rename a.tsx to a.rune.tsx', '$state(0)'],
  ['a factory elsewhere', inModule('export function make() { let a = $state(0); }'), 'rename store.ts to store.rune.ts', '$state(0)', 'src/store.ts'],

  // Exports
  ['export of assigned state', inModule('export let a = $state(0);\nexport const add = () => a++;'), 'a is assigned to, so it cannot be exported', '$state(0)', 'a.rune.ts'],
  ['export by name of assigned state', inModule('let a = $state(0);\na = 1;\nexport { a as b };'), 'a is assigned to', '$state(0)', 'a.rune.ts'],
  ['default export of assigned state', inModule('let a = $state(0);\na = 1;\nexport default a;'), 'a is assigned to', '$state(0)', 'a.rune.ts'],
  ['export of $derived', inModule('export const total = $derived(1);'), 'total is a $derived value and cannot be exported', '$derived(1)', 'a.rune.ts'],
  ['later export of $derived', inModule('const total = $derived(1);\nexport { total };'), 'cannot be exported', '$derived(1)', 'a.rune.ts'],

  // Assignments
  ['to a const $derived', inComponent('const a = $derived(1);\non(() => (a = 2));'), 'a is a const', 'a = 2'],
  ['to a const', inComponent('const a = $state(1);\non(() => (a = 2));'), 'a is a const', 'a = 2'],
  ['by destructuring', inComponent('let a = $state(1);\non(() => ([a] = [2]));'), 'assign to a on its own', '[a] = [2]'],
  ['by a for loop', inComponent('let a = $state(1);\nfor (a of on);'), 'assign to a on its own', 'for (a of'],

  // Other limits of the rewrite
  ['`this` in a getter', inComponent('const a = $state(1);\nreturn { b: 1, get c() { return this.b + a; } };'), 'cannot use `this`', 'this.b'],
  ['a spread after a getter', inComponent('const a = $state(1);\nreturn { get c() { return a; }, ...on };'), 'a spread cannot follow', '...on'],
  ['state as a tag', inComponent('const Tag = $derived(on);\nreturn <Tag />;'), 'cannot be used as a tag', 'Tag />'],
  ['two components in a statement', `${RUNES}export const A = () => { const a = $state(1); }, B = () => { const b = $state(1); };`, 'statement of its own', '() => { const a'],
];

// The part of a message that says what to do instead.
const advice: Case[] = [
  ['in a condition', inComponent('if (on) { let a = $state(0); }'), 'move it to the top of the function', '$state(0)'],
  ['after a return', inComponent('if (!on) return null;\nlet a = $state(0);'), 'move it above the return', '$state(0)'],
  ['in a function inside', inComponent('const make = () => { let a = $state(0); };'), 'at the top of the component or hook', '$state(0)'],
  ['in a nested component', `${RUNES}export function make() {\n  return function Row() { let a = $state(0); };\n}`, 'move it out of the surrounding function', '$state(0)', 'a.rune.tsx'],
  ['an async component', `${RUNES}export async function Page() { let a = $state(0); }`, 'use plain variables', '$state(0)', 'a.rune.tsx'],
  ['a block of a module', inModule('if (true) { let a = $state(0); }'), 'move it out of the block', '$state(0)', 'a.rune.ts'],
  ['a static field', inModule('class A { static done = $state(0); }'), 'at module level', '$state(0)', 'a.rune.ts'],
  ['a computed field name', inModule('class A { [key] = $state(0); }'), 'done = $state', '$state(0)', 'a.rune.ts'],
  ['a decorated field', inModule('class A { @log done = $state(0); }'), 'remove the decorator', '$state(0)', 'a.rune.ts'],
  ['a class inside a function', inModule('export function make() { class A { done = $state(false); } }'), 'move the class out', '$state(false)', 'a.rune.ts'],
  ['a field declared twice', inModule('class A { a = $state(0); get a() { return 1; } }'), 'remove one of them', '$state(0)', 'a.rune.ts'],
  ['a spread after a getter', inComponent('const a = $state(1);\nreturn { get c() { return a; }, ...on };'), 'put the spread first', '...on'],
  ['an unknown state rune', inComponent('const a = $state.frozen(0);'), '$state.raw(…) and $state.snapshot(…)', '$state.frozen'],
  ['an unknown derived rune', inComponent('const a = $derived.of(0);'), '$derived(…) and $derived.by(…)', '$derived.of'],
  ['an unknown effect rune', inComponent('$effect.later(on);'), '$effect.pre(…) and $effect.root(…)', '$effect.later'],
  ['a computed rune name', inComponent('const a = $state[on](0);'), 'write the name out', '$state[on]'],
  ['$derived without an expression', inComponent('const a = $derived();'), '`$derived(a + b)`', '$derived()'],
  ['$effect without a function', inComponent('$effect();'), '`$effect(() => …)`', '$effect()'],
];

test.each(advice)('says what to do: %s', (_, code, message, _at, filename = 'a.tsx') => {
  expect(failure(code, filename).message).toContain(message);
});

/** 1-based line and 0-based column of `text` in `code`. */
function position(code: string, text: string) {
  const index = code.indexOf(text);
  expect(index, text).toBeGreaterThanOrEqual(0);
  const lines = code.slice(0, index).split('\n');
  return { line: lines.length, column: lines.at(-1)!.length };
}

function failure(code: string, filename: string): RuneError {
  try {
    transform(code, filename);
  } catch (error) {
    expect(error).toBeInstanceOf(RuneError);
    return error as RuneError;
  }
  throw new Error('the transform did not fail');
}

test.each(cases)('%s', (_, code, message, at, filename = 'a.tsx') => {
  const error = failure(code, filename);
  expect(error.message).toContain(message);
  expect(error.loc).toEqual(position(code, at));
  expect(error.message).toContain(`${filename}:${error.loc.line}:${error.loc.column + 1}`);
  expect(error.frame).toContain('^');
});

test('a $derived field reading state that a barrel leads to', () => {
  const code = inModule("import { cart } from './store';\nclass A { d = $derived(cart.n); }");
  expect(() => transform(code, 'a.rune.ts')).not.toThrow();
  expect(() => transform(code, 'a.rune.ts', { shared: new Set(['./store']) })).toThrow('cannot read cart');
});

describe('what is allowed', () => {
  test.each([
    ['exporting state that is never assigned', 'export const a = $state({ n: 1 });\nexport { a as b };'],
    ['a factory that declares in a loop', 'export function make() { for (;;) { const a = $state(1); } }'],
    ['a return inside an earlier callback', 'export function useA() { const f = () => { return 1; }; const a = $state(f); }'],
    ['a class expression', 'export const A = class { done = $state(false); };'],
    ['a $derived field calling a shared helper', "import { format } from './f.rune';\nclass A { d = $derived(format(this)); }"],
    ['a $derived field calling a type-wrapped shared helper', "import { format } from './f.rune';\nclass A { d = $derived((format as any)(this)); }"],
    ['a $derived field naming a shared class', "import { Todo } from './todo.rune';\nclass A { d = $derived(this.x instanceof Todo); }"],
    ['a constructor rune with a declared type', 'class A { declare a: number; constructor() { this.a = $state(0); } }'],
    ['a class with a plain accessor field and a rune field', 'class A { accessor plain = 1; a = $state(0); }'],
    ['a class with a non-colliding parameter property', 'class A { a = $state(0); constructor(public readonly label: string) {} }'],
  ])('%s', (_, body) => {
    expect(() => transform(inModule(body), 'a.rune.ts')).not.toThrow();
  });

  test('an anonymous hook is named after its file', () => {
    const code = `${RUNES}export default function () { const a = $state(1); return a; }`;
    const out = transform(code, 'use-cart.ts')!.code;
    expect(out).toContain('const UseCart$ = $$withRunes(function useCart() {');
    expect(out).toContain('const useCart = UseCart$;');
    expect(out).toContain('return useCart$();');
  });

  test('a component and a hook of the same name get different inner names', () => {
    const code = `${RUNES}export function Counter() { const a = $state(1); return <p>{a}</p>; }
export function useCounter() { const b = $state(2); return b; }`;
    const out = transform(code, 'counter.tsx')!.code;
    // Parsing fails on a name declared twice.
    expect(() => parse(out, { sourceType: 'module', plugins: ['jsx', 'typescript'] })).not.toThrow();
  });
});

describe('reactive values made at the module level of a plain file', () => {
  const R = "import { keyed, pages, persisted, resource, searchParam, entryState, ReactiveMap } from '@re-runes/react/reactivity';\n";
  const NS = "import * as R from '@re-runes/react/reactivity';\n";

  test.each([
    ['persisted', `${R}export const theme = persisted('theme', { mode: 'light' });`, 'persisted(', 'a persisted'],
    ['resource', `${R}export const user = resource(() => 1, (n) => n);`, 'resource(', 'a resource'],
    ['searchParam', `${R}export const page = searchParam('page');`, 'searchParam(', 'a searchParam'],
    ['entryState', `${R}export const open = entryState('open', false);`, 'entryState(', 'an entryState'],
    ['pages', `${R}export const list = pages(async () => 1, { next: () => undefined });`, 'pages(', 'a paged resource'],
    ['keyed', `${R}export const of = keyed((id) => resource(() => id, ask));`, 'keyed(', 'a family of `keyed`'],
    ['a persisted with type arguments', `${R}export const theme = persisted<{ mode: string }>('theme', { mode: 'light' });`, 'persisted<', 'a persisted'],
    ['a persisted in a type assertion', `${R}export const theme = persisted('theme', {}) as any;`, "persisted('theme'", 'a persisted'],
    ['a namespace new', `${NS}export const m = new R.ReactiveMap();`, 'new R.ReactiveMap()', 'a ReactiveMap'],
    ['a namespace new of another class', `${NS}export const m = new R.ReactiveSet();`, 'new R.ReactiveSet()', 'a ReactiveSet'],
    ['a namespace call', `${NS}export const theme = R.persisted('theme', {});`, 'R.persisted(', 'a persisted'],
    ['a renamed import', "import { persisted as keep } from '@re-runes/react/reactivity';\nexport const t = keep('t', {});", "keep('t'", 'a persisted'],
    ['inside a block at the module level', `${R}if (true) { var theme = persisted('theme', {}); }`, 'persisted(', 'a persisted'],
    ['a persisted in a plain .tsx', `${R}export const theme = persisted('theme', {});\nexport function A() { return <p />; }`, 'persisted(', 'a persisted', 'theme.tsx'],
    ['a static field', `${R}export class A { static theme = persisted('theme', {}); }`, 'persisted(', 'a persisted'],
  ] as Case[])('%s', (_, code, at, what, file = 'theme.ts') => {
    const rename = file.replace(/(\.[cm]?[jt]sx?)$/, '.rune$1');
    let error: RuneError | undefined;
    try {
      transform(code, file);
    } catch (e) {
      error = e as RuneError;
    }
    expect(error).toBeInstanceOf(RuneError);
    expect(error!.message).toContain(`${what} made outside a component or custom hook can be shared`);
    expect(error!.message).toContain(`must be in a *.rune file: rename ${file} to ${rename}`);
    expect(error!.message).toContain(`${file}:`);
    const line = code.split('\n').find((l) => l.includes(at))!;
    expect(error!.frame).toContain(line);
  });

  test.each([
    ['theme.test.ts', 'theme.test.rune.ts'],
    ['theme.spec.tsx', 'theme.spec.rune.tsx'],
    ['button.stories.tsx', 'button.stories.rune.tsx'],
  ])('%s is not told to be renamed, which would hide it from the test runner', (file, renamed) => {
    const code = `${R}export const theme = persisted('theme', {});`;
    expect(() => transform(code, file)).toThrow('move it into a separate *.rune.ts file and import it');
    expect(() => transform(code, file)).not.toThrow(renamed);
    expect(() => transform(code, file)).toThrow('inside a function, a component or a hook');
  });

  test('a new is told it can be made in a component or a hook, not in any function', () => {
    const code = `${NS}export const m = new R.ReactiveMap();`;
    expect(() => transform(code, 'm.ts')).toThrow('rename m.ts to m.rune.ts, or make it inside a component or a hook');
  });

  test('a rune in a test file is not told to rename it either', () => {
    expect(() => transform(inModule('const a = $state(0);'), 'a.test.ts')).toThrow('move it into a separate *.rune.ts file');
  });

  test('the field advice names the class as it is written', () => {
    const code = `${NS}${RUNES}export class A { done = $state(false); byId = new R.ReactiveMap(); }`;
    expect(() => transform(code, 'a.rune.ts')).toThrow('byId = $state(new R.ReactiveMap(…))');
  });

  test.each([
    ['an optional call', `${R}export const theme = persisted?.('theme', {});`, 'persisted?.'],
    ['an optional namespace call', `${NS}export const theme = R.persisted?.('theme', {});`, 'R.persisted?.'],
    ['an arrow called at once', `${R}export const theme = (() => persisted('theme', {}))();`, 'persisted('],
    ['an async function called at once', `${R}export const theme = (async function () { return persisted('theme', {}); })();`, 'persisted('],
  ])('%s at the module level', (_, code, at) => {
    expect(() => transform(code, 'theme.ts')).toThrow('must be in a *.rune file');
    expect(() => transform(code, 'theme.ts')).toThrow(at);
  });

  test('a function that is only made at the module level is still a function', () => {
    expect(() => transform(`${R}export const make = (() => () => persisted('theme', {}))();`, 'theme.ts')).not.toThrow();
  });

  test('the same code is allowed in a rune file', () => {
    expect(() => transform(`${R}export const theme = persisted('theme', {});`, 'theme.rune.ts')).not.toThrow();
    expect(() => transform(`${NS}export const m = new R.ReactiveMap();`, 'm.rune.ts')).not.toThrow();
  });

  test.each([
    ['inside a function', `${R}export function load() { return persisted('theme', {}); }`, 'theme.ts'],
    ['inside an arrow function', `${R}export const load = () => resource(() => 1, (n) => n);`, 'theme.ts'],
    ['inside a hook', `${R}export function useTheme() { return persisted('theme', {}); }`, 'theme.ts'],
    ['inside a component', `${R}export function A() { const p = searchParam('page'); return <p>{p.current}</p>; }`, 'a.tsx'],
    ['inside a class method', `${R}export class A { go() { return entryState('open', false); } }`, 'a.ts'],
    ['inside an instance field', `${R}export class A { theme = persisted('theme', {}); }`, 'a.ts'],
    ['a namespace call inside a function', `${NS}export function load() { return R.persisted('theme', {}); }`, 'theme.ts'],
    ['a type-only import', "import type { persisted } from '@re-runes/react/reactivity';\nexport type T = typeof persisted;", 'theme.ts'],
    ['a type-only specifier', "import { type persisted } from '@re-runes/react/reactivity';\nexport type T = typeof persisted;", 'theme.ts'],
    ['the name from another package', "import { persisted } from 'some-other-package';\nexport const theme = persisted('theme', {});", 'theme.ts'],
    ['the name from a relative file', "import { persisted } from './persisted';\nexport const theme = persisted('theme', {});", 'theme.ts'],
    ['a local function of the same name', `import { ReactiveMap } from '@re-runes/react/reactivity';\nfunction persisted(k: string) { return k; }\nexport const theme = persisted('theme');\nexport const keep = ReactiveMap;`, 'theme.ts'],
    ['a shadowing parameter', `${R}export const f = (persisted: (k: string) => string) => persisted('a');\nexport const keep = ReactiveMap;`, 'theme.ts'],
    ['a plain file that does not import re-runes', "const persisted = (k: string) => k;\nexport const theme = persisted('theme');", 'theme.ts'],
    ['an import that is not called', `${R}export const make = persisted;\nexport const keep = ReactiveMap;`, 'theme.ts'],
    ['a namespace member that is not called', `${NS}export const make = R.persisted;`, 'theme.ts'],
    ['a namespace of another package', "import * as R from 'other';\nexport const m = new R.ReactiveMap();\nexport const t = R.persisted('t');", 'theme.ts'],
  ] as [string, string, string][])('%s is allowed in a plain file', (_, code, file) => {
    expect(() => transform(code, file)).not.toThrow();
  });
});

describe('a spread argument to a rune', () => {
  test.each([
    ['$state(...a)', 'let x = $state(...a);', '$state(...a)'],
    ['$derived(...a)', 'let x = $derived(...a);', '$derived(...a)'],
    ['$effect(...a)', '$effect(...a);', '$effect(...a)'],
  ])('%s is a RuneError with a code frame', (_name, body, at) => {
    const code = inComponent(`const a = [1];\n${body}`);
    let error: unknown;
    try {
      transform(code, 'a.rune.tsx');
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(RuneError);
    expect((error as Error).message).toContain(at);
  });
});
