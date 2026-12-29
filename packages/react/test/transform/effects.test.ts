// Which values an effect in a component restarts for: those it uses that are not
// state. State is followed at run time instead.
import { describe, expect, test } from 'vitest';
import { transform } from '../../src/transform';

const HEAD = `import { $derived, $effect, $state } from '@re-runes/react';
import { cart } from './cart.rune';
`;

/** The inputs given to the only effect hook in a component with this body. */
function inputs(body: string, params = 'props'): string {
  const code = `${HEAD}export function C(${params}) {\n${body}\n}`;
  const out = transform(code, 'a.tsx')!.code;
  const found = /useEffectRune\(.*, \[([^\]]*)\]\);/s.exec(out);
  expect(found, out).not.toBeNull();
  return found![1]!.replace(/\s+/g, ' ').trim();
}

describe('inputs of an effect', () => {
  test.each([
    ['a destructured prop', '$effect(() => log(title));', 'title', '{ title }'],
    ['a property of props', '$effect(() => log(props.user.name));', 'props?.user?.name'],
    ['not state', 'let a = $state(0); const b = $state({ n: 1 });\n$effect(() => log(a, b.n));', ''],
    ['not module bindings or globals', '$effect(() => log(cart.items, document.title));', ''],
    ['what a $derived reads', 'const a = $derived(props.x * 2);\n$effect(() => log(a));', 'props?.x'],
    ['what a $derived.by reads', 'const a = $derived.by(() => props.x);\n$effect(() => log(a));', 'props?.x'],
    ['what a local function reads', 'const f = () => log(props.x);\n$effect(() => f());', 'props?.x'],
    ['what a function declaration reads', 'function f() { return props.x; }\n$effect(() => log(f()));', 'props?.x'],
    ['what a function given directly reads', 'const f = () => log(props.x);\n$effect(f);', 'props?.x'],
    ['functions that call each other', 'function f() { g(props.x); }\nfunction g() { f(); }\n$effect(() => f());', 'props?.x'],
    ['the object of a method call', '$effect(() => props.items.map(log));', 'props?.items'],
    ['a ref, not what it holds', 'const r = useRef(null);\n$effect(() => r.current.focus());', 'r'],
    ['both sides of an index', '$effect(() => log(props.list[props.at]));', 'props?.list, props?.at'],
    ['the object that is written to', '$effect(() => { props.node.title = 1; });', 'props?.node'],
    ['the shortest of two paths, once', '$effect(() => log(props.a.b, props.a, props.a.c));', 'props?.a'],
    ['not what it declares itself', '$effect(() => { const x = 1; log(x, (y) => y); });', ''],
    ['a hook result', 'const router = useRouter();\n$effect(() => router.push(1));', 'router'],
  ])('%s', (_, body, expected, params?) => {
    expect(inputs(body, params)).toBe(expected);
  });

  // What is built while rendering is a new object every time: its contents count.
  test.each([
    ['a local object', 'const o = { a: props.a };\n$effect(() => log(o));', '$$fresh(o)'],
    ['a sorted copy', 'const s = [...props.items].sort();\n$effect(() => log(s));', '$$fresh(s)'],
    ['a default for a missing value', 'const l = props.list ?? [];\n$effect(() => log(l));', '$$fresh(l)'],
    ['a default in a pattern', 'const { list = [] } = props;\n$effect(() => log(list));', '$$fresh(list)'],
    ['a default of a prop', '$effect(() => log(tags));', '$$fresh(tags)', '{ tags = [] }'],
    ['the rest of the props', '$effect(() => log(rest));', '$$fresh(rest)', '{ a, ...rest }'],
    ['not a part taken from props', 'const { user } = props;\n$effect(() => log(user));', 'user'],
    ['not another name for a prop', 'const u = props.user ?? null;\n$effect(() => log(u));', 'u'],
    ['not a primitive', 'const n = props.a + 1;\n$effect(() => log(n));', 'n'],
    ['not what a hook returns', 'const m = useMemo(() => ({}), []);\n$effect(() => log(m));', 'm'],
    ['an object literal holding a hook result', 'const opts = { value: useThing() };\n$effect(() => log(opts));', '$$fresh(opts)'],
    ['a default in a pattern of a hook result', 'const { list = [] } = useItems();\n$effect(() => log(list));', '$$fresh(list)'],
    ['a hook result with a fallback literal', 'const list = useItems() ?? [];\n$effect(() => log(list));', '$$fresh(list)'],
    ['a conditional between a hook and a literal', 'const alt = props.on ? useA() : { a: 1 };\n$effect(() => log(alt));', '$$fresh(alt)'],
    ['a local function behind a type assertion', 'const f = (() => log(props.x)) as () => void;\n$effect(() => f());', 'props?.x'],
    ['not a bare hook call wrapped in a type assertion', 'const v = (useThing as any)();\n$effect(() => log(v));', 'v'],
  ])('%s', (_, body, expected, params?) => {
    expect(inputs(body, params)).toBe(expected);
  });

  test('TSTypeAssertion <T>expr in .ts does not mark a non-new value as fresh', () => {
    const code = `${HEAD}export function useItem(props: { x: unknown }) {
  const v = <{ a: number }>props.x;
  $effect(() => log(v));
}`;
    const out = transform(code, 'a.ts')!.code;
    expect(out).toContain('useEffectRune(() => log(v), [v]);');
    expect(out).not.toContain('$$fresh');
  });

  test('those that it uses through a $derived come again apart', () => {
    const code = `${HEAD}export function C({ a, b, c }) {
  const d = $derived(a.x + b);
  const read = () => d + c;
  $effect(() => log(a.x, read()));
}`;
    const out = transform(code, 'a.tsx')!.code;
    expect(out).toContain('useEffectRune(() => log(a.x, read()), [a?.x, b, c], [a?.x, b]);');
  });

  test('$effect.pre has them too', () => {
    const code = `${HEAD}export function C({ a }) { $effect.pre(() => log(a)); }`;
    expect(transform(code, 'a.tsx')!.code).toContain('usePreEffectRune(() => log(a), [a]);');
  });
});
