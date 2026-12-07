import { parse } from '@babel/parser';
import { describe, expect, test } from 'vitest';
import { RuneError, transform } from '../../src/transform';

const RUNES = `import { $derived, $effect, $state } from 're-runes';\n`;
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
  ['in an async component', `${RUNES}export async function Page() { let a = $state(0); }`, 'async component', '$state(0)', 'a.rune.tsx'],
  ['in a block of a module', inModule('if (true) { let a = $state(0); }'), 'top level of the module', '$state(0)', 'a.rune.ts'],
  ['in a class field', inModule('class A { done = $state(false); }'), 'class fields is not supported yet', '$state(false)', 'a.rune.ts'],

  ['in a class component', inModule('class A extends Component { render() { let a = $state(0); } }'), 'class components cannot use runes', '$state(0)', 'a.rune.tsx'],
  ['in a React.PureComponent', inModule('class A extends React.PureComponent { go() { let a = $state(0); } }'), 'class components cannot use runes', '$state(0)'],

  // What it may initialize
  ['as an argument', inComponent('on($state(0));'), 'variable of its own', '$state(0)'],
  ['with destructuring', inComponent('const { a } = $state({ a: 1 });'), 'variable of its own', '$state({'],
  ['with var', inComponent('var a = $state(0);'), 'variable of its own', '$state(0)'],
  ['without a call', inComponent('const make = $state;'), 'can only be called', '$state;'],
  ['by an unknown name', inComponent('const a = $state.frozen(0);'), 'unknown rune $state.frozen', '$state.frozen'],
  ['$derived without an expression', inComponent('const a = $derived();'), '$derived needs an expression', '$derived()'],
  ['a namespace import', `import * as R from 're-runes';\n`, 'import the runes by name', '* as R'],

  // Effects
  ['$effect in a condition', inComponent('if (on) $effect(() => on());'), 'top level of the component', '$effect(()'],
  ['$effect after a return', inComponent('if (!on) return null;\n$effect(() => on());'), 'cannot come after a return', '$effect(()'],
  ['$effect in a handler', inComponent('const go = () => { $effect(() => on()); };'), 'not in a function inside it', '$effect(()'],
  ['$effect at module level', inModule('$effect(() => {});'), '$effect.root(', '$effect(()', 'a.rune.ts'],
  ['$effect used as a value', inComponent('const stop = $effect(() => {});'), 'statement of its own', '$effect(()'],
  ['$effect without a function', inComponent('$effect();'), '$effect needs a function', '$effect()'],
  ['$effect.tracking', inComponent('const a = $effect.tracking();'), '$effect.tracking is not supported yet', '$effect.tracking'],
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
  ['to a $derived', inComponent('let a = $derived(1);\non(() => (a = 2));'), '$derived value cannot be assigned', 'a = 2'],
  ['to a const', inComponent('const a = $state(1);\non(() => (a = 2));'), 'a is a const', 'a = 2'],
  ['by destructuring', inComponent('let a = $state(1);\non(() => ([a] = [2]));'), 'assign to a on its own', '[a] = [2]'],
  ['by a for loop', inComponent('let a = $state(1);\nfor (a of on);'), 'assign to a on its own', 'for (a of'],

  // Other limits of the rewrite
  ['`this` in a getter', inComponent('const a = $state(1);\nreturn { b: 1, get c() { return this.b + a; } };'), 'cannot use `this`', 'this.b'],
  ['a spread after a getter', inComponent('const a = $state(1);\nreturn { get c() { return a; }, ...on };'), 'a spread cannot follow', '...on'],
  ['state as a tag', inComponent('const Tag = $derived(on);\nreturn <Tag />;'), 'cannot be used as a tag', 'Tag />'],
  ['two components in a statement', `${RUNES}export const A = () => { const a = $state(1); }, B = () => { const b = $state(1); };`, 'statement of its own', '() => { const a'],
];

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

describe('what is allowed', () => {
  test.each([
    ['exporting state that is never assigned', 'export const a = $state({ n: 1 });\nexport { a as b };'],
    ['a factory that declares in a loop', 'export function make() { for (;;) { const a = $state(1); } }'],
    ['a return inside an earlier callback', 'export function useA() { const f = () => { return 1; }; const a = $state(f); }'],
  ])('%s', (_, body) => {
    expect(() => transform(inModule(body), 'a.rune.ts')).not.toThrow();
  });

  test('an anonymous hook is named after its file', () => {
    const code = `${RUNES}export default function () { const a = $state(1); return a; }`;
    const out = transform(code, 'use-cart.ts')!.code;
    expect(out).toContain('const UseCart$ = $$withRunes(function useCart(...$$args) {');
    expect(out).toContain('const useCart = UseCart$;');
    expect(out).toContain('return useCart$(...$$args);');
  });

  test('a component and a hook of the same name get different inner names', () => {
    const code = `${RUNES}export function Counter() { const a = $state(1); return <p>{a}</p>; }
export function useCounter() { const b = $state(2); return b; }`;
    const out = transform(code, 'counter.tsx')!.code;
    // Parsing fails on a name declared twice.
    expect(() => parse(out, { sourceType: 'module', plugins: ['jsx', 'typescript'] })).not.toThrow();
  });
});
