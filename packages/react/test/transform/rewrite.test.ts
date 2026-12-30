// Inputs that once gave wrong output.
import { parse } from '@babel/parser';
import { describe, expect, test } from 'vitest';
import { transform } from '../../src/transform';

const RUNES = `import { $state } from '@re-runes/react';\n`;

function rewrite(code: string, filename = 'a.tsx'): string {
  const out = transform(code, filename)!.code;
  // It has to be code that can be read again.
  parse(out, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
  return out;
}

test.each([
  ['(n as number) = 2', 'n.set(2)'],
  ['(n as any)++', '$$update(n, 1)'],
  ['n! += 1', 'n.set(n.get() + 1)'],
  ['(n satisfies number) = 3', 'n.set(3)'],
  ['[(n as number)] = [1]', null],
])('a write through a type wrapper: %s', (write, expected) => {
  const code = `${RUNES}export function A() { let n = $state(0); return <p onClick={() => ${write}}>{n}</p>; }`;
  if (expected) expect(rewrite(code)).toContain(expected);
  else expect(() => transform(code, 'a.tsx')).toThrow('assign to n on its own');
});

test('state assigned through a type wrapper cannot be exported either', () => {
  const code = `${RUNES}export let n = $state(0);\nexport function inc() { n! += 1; }`;
  expect(() => transform(code, 's.rune.ts')).toThrow('n is assigned to, so it cannot be exported');
});

test.each([
  ['a const', 'export const Tree = function Node({ kids }) {', '}'],
  ['forwardRef', "import { forwardRef } from 'react';\nexport const Tree = forwardRef(function Node({ kids }, ref) {", '});'],
])('a named function expression keeps working under its own name: %s', (_, start, end) => {
  const out = rewrite(
    `${RUNES}${start} const n = $state(0); return <ul>{kids.map((k) => <Node kids={k} />)}{Node.displayName}{n}</ul>; ${end}`,
  );
  expect(out).not.toMatch(/\bNode\b/);
  expect(out).toContain('<Tree kids={k} />');
  expect(out).toContain('Tree.displayName');
});

test('an imported hook used as a value is left alone', () => {
  const out = rewrite(
    `import { cart } from './cart.rune';\nimport { useStore } from './store';\n` +
      `export function A() { const n = useStore((s) => s.n); return <p onClick={() => useStore.getState().reset()}>{n}{cart.n}</p>; }`,
  );
  expect(out).toContain('useStore.getState()');
  expect(out).not.toContain('useModuleRune($$scope, useStore)');
});

test('wrappers of function declarations come before any other code', () => {
  const out = rewrite(
    `import { cart } from './cart.rune';\nexport const routes = [Home];\nimport x from 'x';\n` +
      `function Home() { return <p>{cart.n}{x}</p>; }`,
  );
  expect(out.indexOf('const Home =')).toBeGreaterThanOrEqual(0);
  expect(out.indexOf('const Home =')).toBeLessThan(out.indexOf('const routes'));
});

test('output that is transformed again is left alone', () => {
  const once = rewrite(`import { cart } from './cart.rune';\nexport const A = () => <p>{cart.n}</p>;`);
  expect(transform(once, 'a.tsx')).toBeNull();
});

test('JavaScript is not read as TypeScript', () => {
  const out = transform(
    `${RUNES}let n = $state(1);\nexport const f = (a, c) => [a < n, c > (a)];\nexport const g = () => n++;`,
    'a.rune.js',
  )!.code;
  expect(out).toContain('a < n.get(), c > a');
});

test.each([
  ['in useMemo', 'const c = useMemo(() => createCounter(), []);'],
  ['in a handler only', 'const c = () => createCounter();'],
])('a component that calls a rune file import %s gets a render scope', (_, line) => {
  const out = rewrite(
    `import { useMemo } from 'react';\nimport { createCounter } from './counter.rune';\n` +
      `export function A() { ${line} return <p>{String(c)}</p>; }`,
  );
  expect(out).toContain('useRuneScope()');
});

// Bug 1: Type wrappers at call sites & localFunction & TSTypeAssertion
test('type wrappers around rune calls, wrappers, and local functions work', () => {
  const out = rewrite(
    `import { memo, useMemo } from 'react';
import { $derived, $effect, $inspect, $state, useFactory } from '@re-runes/react';
import { cart, create } from './cart.rune';
const helper = (() => cart.n) as () => number;
export const A = (memo as typeof memo)(function A(props: { x: number }) {
  let n = ($state as any)(0);
  const d = ($derived as any)(n * 2);
  ($effect as any)(() => { ($inspect.trace() as void); console.log(d); });
  ($inspect(n) as any).with(console.log);
  const f = (useFactory as any)(() => create());
  const h = useMemo((() => (helper as any)()) as () => number, []);
  const h2 = (helper as any)();
  const { items } = cart as typeof cart;
  return <p onClick={(() => n++) as () => void}>{items.length}{h}{h2}{f.n}</p>;
});`,
  );
  expect(out).toContain('useStateRune');
  expect(out).toContain('useDerivedRune');
  expect(out).toContain('useEffectRune');
  expect(out).toContain('useInspectRune');
  expect(out).toContain('$$trace');
  expect(out).toContain('useModuleRune($$scope, cart, ["items"])');
  expect(out).toContain('useModuleFunction($$scope, helper)');
  expect(out).toContain('(memo as typeof memo)($$withRunes');
});

// Bug 2: unwrapTargets limited to rune bindings
test('type wrappers on non-rune targets and private rune fields are preserved/handled', () => {
  const out = rewrite(
    `${RUNES}export function A(items: number[]) {
  let r = $state(0);
  let plain: number | undefined = 0;
  plain!++;
  (plain as number) = 2;
  [(plain as number)] = [3];
  for ((plain as number) of items) {}
  return <p onClick={() => r++}>{r}{plain}</p>;
}`,
  );
  expect(out).toContain('plain!++');
  expect(out).toContain('(plain as number) = 2');
  expect(out).toContain('[plain as number] = [3]');
  expect(out).toContain('for (plain as number of items)');

  const cls = transform(
    `${RUNES}export class Box { #x = $state(0); #p?: number; inc() { this.#x!++; this.#p!++; } }`,
    'box.rune.ts',
  )!.code;
  expect(cls).toContain('$$update(this.#x, 1)');
  expect(cls).toContain('this.#p!++');
});

// Bug 3: $$scope & runtime imports collision safety
test('$$scope, $$args, and runtime helper/hook names avoid collisions', () => {
  const out = rewrite(
    `import { $state } from '@re-runes/react';
const $$state = 1;
const useStateRune = () => 1;
export function A({ $$scope, $$args }: { $$scope: string; $$args: string }) {
  const _scope = 1;
  let n = $state(0);
  return <p onClick={() => n++}>{n}{$$scope}{$$args}{_scope}{$$state}{useStateRune()}</p>;
}
export function B() {
  let m = $state(1);
  return <p>{m}</p>;
}`,
  );
  expect(out).toContain('useStateRune as useStateRune2');
  expect(out).toContain('const _scope2 = useRuneScope()');
  // Non-colliding component still uses $$scope
  expect(out).toContain('function B$() {\n  const $$scope = useRuneScope()');
  // In a rune file, $$state helper collides with user's $$state
  const mod = transform(
    `import { $state } from '@re-runes/react';\nconst $$state = 1;\nlet x = $state(0);\nexport const inc = () => [x++, $$state];`,
    'mod.rune.ts',
  )!.code;
  expect(mod).not.toMatch(/state as \$\$state\b/);
});

// Bug 4: hoist() keeps generics & forwardRef arity
test('hoist preserves generics, return type, forwardRef arity, rest, optional, and this params', () => {
  const out = rewrite(
    `import { forwardRef, type ReactNode } from 'react';
import { $state } from '@re-runes/react';
export function List<T extends { id: string }>({ items }: { items: T[] }): ReactNode {
  const n = $state(0);
  return <p>{items.length + n}</p>;
}
export const Field = forwardRef<HTMLInputElement, { label: string }>(function Field(props, ref) {
  const n = $state(0);
  return <input ref={ref} value={props.label + n} readOnly />;
});
export function WithExtra(this: { a: number }, label?: string, ...rest: number[]) {
  const n = $state(0);
  return <p>{label}{rest.length + n}</p>;
}`,
  );
  expect(out).toContain('function List<T extends {');
  expect(out).toContain('$$arg0: {\n  items: T[];\n}): ReactNode {\n  return useList$<T>($$arg0);');
  expect(out).toContain('function Field(props, ref) {\n  return useField$(props, ref);\n}');
  expect(out).toContain('function WithExtra(this: {');
  expect(out).toContain('useWithExtra$(label, ...rest)');
  expect(out).not.toContain('...$$args');
});

// Bug 5: on* render props returning JSX
test('on* render props returning JSX track keys while event handlers do not', () => {
  const out = rewrite(
    `import { app } from './app.rune';
export function View() {
  return (
    <List
      onRenderItem={() => <li>{app.title}</li>}
      onClick={() => app.clicks++}
      onKeyDown={(() => app.keys++) as () => void}
    />
  );
}`,
  );
  expect(out).toContain('useModuleRune($$scope, app, ["title"])');
});

// Bug 6: <ui.Button />
test('member tags <ui.Button /> route, narrow keys, and hoist .get()', () => {
  const out = rewrite(
    `import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { $state } from '@re-runes/react';
import { ui } from './ui.rune';
export function App() {
  const local = $state({ Box: (p: { children?: any }) => <div {...p} /> });
  return (
    <React.Fragment>
      <Dialog.Root>
        <ui.Button>hi</ui.Button>
        <local.Box>ok</local.Box>
      </Dialog.Root>
    </React.Fragment>
  );
}
export const Arrow = () => <ui.Button>go</ui.Button>;`,
  );
  expect(out).toContain('useModuleRune($$scope, ui, ["Button"])');
  expect(out).not.toContain('useModuleRune($$scope, React');
  expect(out).not.toContain('useModuleRune($$scope, Dialog');
  expect(out).toMatch(/<_ui\d+\.Button>hi<\/_ui\d+\.Button>/);
  expect(out).toMatch(/<_local\d*\.Box>ok<\/_local\d*\.Box>/);
});

// Bug 8: import type * as & export type { derived }
test('type-only namespace/specifier imports and type-only exports of derived are allowed', () => {
  const mod = transform(
    `import type * as R from '@re-runes/react';
import { type StateRune, type $state as S, $derived, $state } from '@re-runes/react';
let count = $state(0);
export const inc = () => count++;
const total = $derived(count * 2);
export type { total, R, StateRune, S };
export { type count };`,
    'a.rune.ts',
  )!.code;
  expect(mod).toContain('import type * as R');
  expect(mod).toContain('export type { total');
  expect(mod).toContain('export { type count }');
});

// Bug 11: Computed accessor pairs
test('computed accessor pairs merge matching pure keys and layer distinct/impure ones', () => {
  const out = rewrite(
    `${RUNES}export function usePair(k: string, k2: string, next: () => string) {
  let n = $state(0);
  const same = { get [k]() { return n; }, set [k](v: number) { n = v; } };
  const stat = { get a() { return n; }, set ['a'](v: number) { n = v; } };
  const distinct = { get [k]() { return n; }, set [k2](v: number) { n = v; } };
  const impure = { get [next()]() { return n; }, set [next()](v: number) { n = v; } };
  return { same, stat, distinct, impure };
}`,
    'a.ts',
  );
  expect(out).toContain('const same = $$accessors({}, {\n    [k]: {\n      get()');
  expect(out).toContain('const stat = $$accessors({}, {\n    a: {\n      get()');
  expect(out).toContain('const distinct = $$accessors($$accessors({}, {\n    [k]: {');
  expect(out).toContain('const impure = $$accessors($$accessors({}, {\n    [next()]: {');
});

// Bug 12: BigInt n++ through $$update
test('BigInt discarded n++ uses $$update instead of + 1', () => {
  const out = rewrite(
    `${RUNES}export function Counter() {
  let n = $state(0n);
  return <button onClick={() => { n++; --n; }}>{String(n)}</button>;
}`,
  );
  expect(out).toContain('$$update(n, 1)');
  expect(out).toContain('$$updatePre(n, -1)');
  expect(out).not.toContain('+ 1');
});

describe('the body of a rune file runs outside any render', () => {
  const store = `${RUNES}export const n = $state({ count: 0 });\nexport function inc() { n.count++; }`;

  test('is between a start and an end, after the imports', () => {
    const lines = rewrite(store, 's.rune.ts').split('\n');
    const start = lines.findIndex((line) => line.startsWith('$$moduleStart('));
    const lastImport = lines.map((line) => line.startsWith('import ')).lastIndexOf(true);
    expect(start).toBeGreaterThan(lastImport);
    expect(lines.filter((line) => line.trim() !== '').at(-1)).toBe('$$moduleEnd();');
  });

  test('also when the file has no runes in it', () => {
    const out = rewrite(
      `import { ReactiveMap } from '@re-runes/react/reactivity';\nexport const map = new ReactiveMap();`,
      's.rune.ts',
    );
    expect(out).toContain('$$moduleStart();');
    expect(out).toContain('$$moduleEnd();');
  });

  test('a file that only passes things on is wrapped as well, and its exports stay', () => {
    const out = rewrite(`${RUNES}export * from './other.rune';\nexport const a = $state(1);`, 's.rune.ts');
    expect(out).toContain("export * from './other.rune'");
    expect(out).toContain('$$moduleStart();');
  });

  test('not a component file or a hook file', () => {
    const component = `${RUNES}export function A() { const n = $state(0); return <p>{n}</p>; }`;
    expect(rewrite(component, 'a.tsx')).not.toContain('moduleStart');
    const hook = `${RUNES}export function useA() { const n = $state(0); return n; }`;
    expect(rewrite(hook, 'use-a.ts')).not.toContain('moduleStart');
  });

  test('takes another name when the file uses that one', () => {
    const out = rewrite(`${store}\nconst $$moduleStart = 1;`, 's.rune.ts');
    expect(out).toMatch(/import \{[^}]*moduleStart as (?!\$\$moduleStart\b)\w+/);
  });

  test('is not done twice to what has been done', () => {
    const once = transform(store, 's.rune.ts')!.code;
    expect(transform(once, 's.rune.ts')).toBeNull();
  });
});

describe('a component that reads a same-file instance through a function', () => {
  const MAP = `import { ReactiveMap } from '@re-runes/react/reactivity';\n`;
  const NS = `import * as R from '@re-runes/react/reactivity';\n`;
  const component = 'export function Comp() { return <p>{size()}</p>; }';

  test.each([
    [
      'a ReactiveMap',
      `${MAP}const m = new ReactiveMap();\nfunction size() { return m.size; }\n${component}`,
    ],
    [
      'a ReactiveMap through a namespace',
      `${NS}const m = new R.ReactiveMap();\nfunction size() { return m.size; }\n${component}`,
    ],
    [
      'an arrow function',
      `${MAP}const m = new ReactiveMap();\nconst size = () => m.size;\n${component}`,
    ],
    [
      'a class with a $state field',
      `${RUNES}class Store { n = $state(0); }\nconst m = new Store();\nfunction size() { return m.n; }\n${component}`,
    ],
    [
      'a type-wrapped instance',
      `${MAP}const m = new ReactiveMap() as ReactiveMap<string, number>;\nfunction size() { return m.size; }\n${component}`,
    ],
    [
      'a second function in between',
      `${MAP}const m = new ReactiveMap();\nfunction raw() { return m.size; }\nfunction size() { return raw() + 1; }\n${component}`,
    ],
  ])('is rewritten for %s', (_, code) => {
    const out = rewrite(code, 'a.rune.tsx');
    expect(out).toContain('useModuleFunction');
  });

  test('a function that does not touch the instance is left alone', () => {
    const code = `${MAP}const m = new ReactiveMap();\nfunction size() { return 1; }\nexport const keep = m;\n${component}`;
    expect(rewrite(code, 'a.rune.tsx')).not.toContain('useModuleFunction');
  });

  test('a built-in such as Map is not state', () => {
    const code = `${MAP}const m = new Map();\nfunction size() { return m.size; }\nexport const keep = ReactiveMap;\n${component}`;
    expect(rewrite(code, 'a.rune.tsx')).not.toContain('useModuleFunction');
  });

  test('a function reading an instance made in a function is left alone', () => {
    const code = `${MAP}function size() { const m = new ReactiveMap(); return m.size; }\nexport const keep = ReactiveMap;\n${component}`;
    expect(rewrite(code, 'a.rune.tsx')).not.toContain('useModuleFunction');
  });
});

describe('functions that call each other and read module state', () => {
  const code = `${RUNES}let count = $state(0);
function a() { b(); return count; }
function b() { return a(); }
export function First() { return <p>{a()}</p>; }
export function Second() { return <p>{b()}</p>; }`;

  test('both components are rewritten, whatever order the functions are in', () => {
    const out = rewrite(code, 'a.rune.tsx');
    expect(out.match(/useModuleFunction\(\$\$scope, a\)/g)).toHaveLength(1);
    expect(out).toContain('useModuleFunction($$scope, b)');
  });

  test('a cycle without state is left alone', () => {
    const plain = code.replace('return count;', 'return 1;') + '\nexport const keep = () => count;';
    expect(rewrite(plain, 'a.rune.tsx')).not.toContain('useModuleFunction');
  });
});

describe('a rune file that imports only the query or devtools entry', () => {
  test.each(['query', 'devtools'])('is marked as module code with %s', (entry) => {
    const code = `import { make } from '@re-runes/react/${entry}';\nexport const q = make();`;
    const out = rewrite(code, 'q.rune.ts');
    expect(out).toContain('$$moduleStart();');
    expect(out).toContain('$$moduleEnd();');
  });

  test('a plain file with that import is left alone', () => {
    const code = `import { make } from '@re-runes/react/query';\nexport const q = make();`;
    expect(transform(code, 'q.ts')).toBeNull();
  });
});

describe('a long chain of functions', () => {
  test('is looked at once for each function, not once for each caller', async () => {
    const babel: any = await import('@babel/traverse');
    const NodePath = (babel.default?.NodePath ?? babel.NodePath) as { prototype: { traverse: (...a: unknown[]) => unknown } };
    const n = 300;
    const fns = Array.from({ length: n }, (_, i) =>
      i === n - 1 ? `function f${i}() { return 1; }` : `function f${i}() { return f${i + 1}(); }`,
    ).join('\n');
    const components = Array.from({ length: n }, (_, i) => `export function C${i}() { return <p>{f${i}()}</p>; }`).join('\n');
    const code = `${RUNES}export const keep = $state(0);\n${fns}\n${components}`;
    const original = NodePath.prototype.traverse;
    let walks = 0;
    NodePath.prototype.traverse = function (this: unknown, ...args: unknown[]) {
      walks++;
      return original.apply(this, args);
    };
    try {
      transform(code, 'a.rune.tsx');
    } finally {
      NodePath.prototype.traverse = original;
    }
    // One walk of each function is n. Looking at the chain again for each caller is n * n / 2.
    expect(walks).toBeLessThan(n * 4);
  });
});

// The shared compiler (Vue and Angular) rewrites `typeof n` to the type of the value, since Angular
// checks the types of what it wrote (M65). This one need not: the types are checked on the file as
// written, and the bundler erases them from the output. The test keeps that difference on record.
test('a typeof of a state variable in a type is left as written', () => {
  const out = rewrite(
    `${RUNES}export function A() { let n = $state(0); const a: typeof n = 1; function r(v: typeof n): typeof n { return v; } return <p onClick={() => { n = r(a); }}>{n}</p>; }`,
  );
  expect(out).toContain('const a: typeof n = 1;');
  expect(out).toContain('function r(v: typeof n): typeof n {');
  expect(out).toContain('n.set(r(a))');
});
