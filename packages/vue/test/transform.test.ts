import { describe, expect, it } from 'vitest';
import { RuneError, transform } from '../src/transform.ts';

const IMPORT = `import { $state, $derived, $effect, $inspect } from '@re-runes/vue';\n`;
const run = (body: string, file = 'x.rune.ts', options?: Parameters<typeof transform>[2]) =>
  transform(IMPORT + body, file, options)!.code;


describe('what it leaves alone', () => {
  it('returns null for a file that does not import the package', () => {
    expect(transform('const a = $state(1);', 'x.ts')).toBeNull();
    expect(transform('const a = 1;', 'x.ts')).toBeNull();
  });

  it('removes the rune names from the import and keeps the rest', () => {
    const out = transform(`import { $state, untrack } from '@re-runes/vue';\nlet a = $state(1); a++; untrack(() => a);`, 'x.ts')!.code;
    expect(out).toContain(`import { untrack } from '@re-runes/vue'`);
    expect(out).not.toContain('$state');
  });

  it('does not take a parameter named like a rune for the rune', () => {
    const out = run(`export function f($state: (n: number) => number) { return $state(1); }`);
    expect(out).toContain('return $state(1)');
  });
});

describe('variables', () => {
  it('makes a let a ref and a const object reactive', () => {
    const out = run(`let a = $state(1); const o = $state({ x: 1 }); const r = $state.raw({ y: 1 }); a++; o.x++; export const f = () => [a, o, r];`);
    expect(out).toContain('const a = $$ref(1)');
    expect(out).toContain('const o = $$reactive({ x: 1 })');
    expect(out).toContain('const r = $$shallowRef({ y: 1 })');
    expect(out).toContain('a.value++');
    expect(out).toContain('[a.value, o, r.value]');
  });

  it('writes shorthand properties out', () => {
    const out = run(`let a = $state(1); a++; export const o = () => ({ a });`);
    expect(out).toContain('{ a: a.value }');
  });

  it('makes a let in <script setup> always a ref, so that a template can assign it', () => {
    const out = run(`let a = $state(1);`, 'X.vue', { component: true, script: { start: 0, end: IMPORT.length + 18, lang: 'ts' } });
    expect(out).toContain('$$ref(1)');
  });

  it('turns $derived into computed and $derived.by too', () => {
    const out = run(`let a = $state(1); const b = $derived(a + 1); const c = $derived.by(() => a * 2); a++; export { b, c };`.replace('export { b, c };', 'export const f = () => [b, c];'));
    expect(out).toContain('$$computed(() => (a.value + 1))');
    expect(out).toContain('$$computed(() => a.value * 2)');
    expect(out).toContain('[b.value, c.value]');
  });

  it('makes a let $derived in <script setup> writable, so that a template can assign it', () => {
    const code = `${IMPORT}let d = $derived(1 + 1);\nconst e = $derived(2 + 2);`;
    const out = transform(code, 'X.vue', { component: true, script: { start: 0, end: code.length, lang: 'ts' } })!.code;
    expect(out).toContain('const d = $$writableDerived(() => (1 + 1))');
    expect(out).toContain('const e = $$computed(() => (2 + 2))');
  });

  it('marks an instance after each super(), also one in a branch, in code without semicolons', () => {
    const out = run(`class B {}\nexport class C extends B {\n  n = $state(0)\n  constructor(f: boolean) {\n    if (f) super(); else super()\n  }\n}`);
    expect(out).toContain('#n = $$ref(0); get n()');
    expect(out).toContain('if (f) (super(), $$markRaw(this)); else (super(), $$markRaw(this))');
  });

  it('turns an assigned $derived into a writable one', () => {
    const out = run(`let a = $state(1); let b = $derived(a + 1); b = 5; export const f = () => b;`);
    expect(out).toContain('$$writableDerived(');
  });

  // `typeof a` is the type of the value, not of the handle (audit T7): it is `typeof a.value`, so `type T` is a number.
  it('keeps types out of the rewrite, but a typeof query is the type of the value', () => {
    const out = run(`let a = $state(1); a++; export type T = typeof a; export const f = (): number => a;`);
    expect(out).toContain('typeof a.value;');
  });
});

describe('effects and other calls', () => {
  it('maps $effect, $effect.pre, $effect.root and $state.snapshot', () => {
    const out = run(`const o = $state({}); $effect(() => {}); $effect.pre(() => {}); export const s = $effect.root(() => {}); export const c = $state.snapshot(o);`);
    expect(out).toContain('$$effect(');
    expect(out).toContain('$$effectPre(');
    expect(out).toContain('$$effectRoot(');
    expect(out).toContain('$$snapshot(o)');
  });

  it('turns $inspect into a call that reads the values', () => {
    const out = run(`let a = $state(1); a++; $inspect(a); $inspect(a).with(console.log);`);
    expect(out).toContain('$$inspect(() => [a.value])');
    expect(out).toContain('$$inspect(() => [a.value], console.log)');
  });
});

describe('classes', () => {
  it('makes fields private refs with an accessor, and reads them as members', () => {
    const out = run(`export class C { n = $state(1); d = $derived(this.n * 2); r = $state.raw(0); inc() { this.n++; } }`);
    expect(out).toContain('#n = $$ref(1); get n() { return this.#n.value; } set n(v) { this.#n.value = v; }');
    expect(out).toContain('#d = $$computed(() => (this.n * 2)); get d() { return this.#d.value; }');
    expect(out).toContain('#r = $$shallowRef(0)');
    expect(out).toContain('$$markRaw(this)');
    expect(out).toContain('this.n++');
  });

  it('puts markRaw after super() in a derived class', () => {
    const out = run(`class B {} export class C extends B { n = $state(1); constructor() { super(); this.n = 2; } }`);
    expect(out.indexOf('super()')).toBeLessThan(out.indexOf('$$markRaw(this)'));
  });

  it('handles a field declared in the constructor', () => {
    const out = run(`export class C { n: number; constructor(n: number) { this.n = $state(n); } }`);
    // The declared type goes to the accessors and to the helper (audit TR-8).
    expect(out).toContain('this.#n = $$ref<number>(n)');
    expect(out).toContain('get n(): number');
  });

  it('handles a private field declared in the constructor', () => {
    const out = run(
      `export class C { #n: number; d: number; constructor(n: number) { this.#n = $state(n); this.d = $derived(this.#n * 2); } inc() { this.#n++; } }`,
    );
    expect(out).toContain('this.#n = $$ref<number>(n)'); // the declaring statement is not a `.value` write
    expect(out).toContain('this.#n.value * 2');
    expect(out).toContain('this.#n.value++');
    expect(out).not.toContain('$state');
    expect(out).not.toContain('#n: number'); // what it holds is a handle, not a number
  });

  it('refuses a static field and a computed name', () => {
    expect(() => run(`class C { static n = $state(1); }`)).toThrow(/cannot be a static field/);
    expect(() => run(`const k = 'a'; class C { [k] = $state(1); }`)).toThrow(/computed name/);
  });

  it('refuses a private name it would use', () => {
    expect(() => run(`class C { #n = 1; n = $state(1); }`)).toThrow(/already has a private #n/);
  });
});

describe('$inspect.trace', () => {
  it('becomes a call of the runtime in an effect, with the file and line as its label', () => {
    const out = run(`$effect(() => {\n  $inspect.trace();\n});\n$effect.pre(() => { $inspect.trace('pre'); });`);
    expect(out).toContain(`$$trace('x.rune.ts:3')`);
    expect(out).toContain(`$$trace('pre')`);
  });

  it('is not allowed in $derived.by, which Vue gives no way to trace', () => {
    expect(() => run(`let a = $state(1); const d = $derived.by(() => { $inspect.trace('d'); return a; });`)).toThrow(/first statement.*\$derived\.by is not traced in Vue/);
  });
});

describe('mistakes', () => {
  const fails = (body: string, message: RegExp) => {
    let error: unknown;
    try {
      run(body);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(RuneError);
    expect((error as Error).message).toMatch(message);
    return error as RuneError;
  };

  it('refuses a rune that is not a declaration', () => {
    fails(`export const f = () => $state(1);`, /must be the initial value/);
  });

  it('refuses a destructured declaration, var and several declarators', () => {
    fails(`const { a } = $state({ a: 1 });`, /cannot be destructured/);
    fails(`var a = $state(1);`, /needs let or const, not var/);
    fails(`let a = $state(1), b = 2;`, /on its own/);
  });

  it('refuses an exported handle and an assigned $derived by destructuring', () => {
    fails(`export let a = $state(1); a++;`, /handle cannot be exported/);
    fails(`let a = $state(1); [a] = [2];`, /destructuring/);
  });

  it('refuses an unknown rune', () => {
    fails(`const a = $state.nothing(1);`, /unknown rune/);
  });

  it('says where, with a code frame', () => {
    const error = fails(`\n\nlet { a } = $state({});`, /x\.rune\.ts:4:/);
    expect(error.loc.line).toBe(4);
    expect(error.frame).toContain('let { a }');
  });
});

describe('source maps', () => {
  it('maps a line back to where it was', () => {
    const out = transform(IMPORT + `let a = $state(1);\na++;\nexport const f = () => a;\n`, 'x.ts')!;
    expect(out.map.sources).toEqual(['x.ts']);
    expect(out.map.mappings.length).toBeGreaterThan(0);
  });
});

describe('the build for the server (the request guard)', () => {
  const server = { ssr: true };
  const MARKS = /import \{[^}]*\$\$moduleStart[^}]*\} from '@re-runes\/vue\/internal\/guarded'/;

  it('marks the body of a module, and takes the markers and the state from the guarded module', () => {
    const out = run(`export const o = $state({ n: 0 });\nexport const f = () => o.n;`, 'x.rune.ts', server);
    expect(out).toMatch(MARKS);
    expect(out).toMatch(/\$\$moduleEnd/);
    expect(out).toContain(`from '@re-runes/vue/internal/guarded'`);
    expect(out).toMatch(/\$\$moduleStart\(\);/);
    expect(out.trimEnd()).toMatch(/;\$\$moduleEnd\(\);$/);
  });

  it('marks a file that only imports from the reactivity module, as it makes state without a rune', () => {
    const out = transform(`import { ReactiveMap } from '@re-runes/vue/reactivity';\nexport const m = new ReactiveMap();`, 'x.ts', { ssr: true })!.code;
    expect(out).toMatch(MARKS);
  });

  it('waits outside the body at a top-level await', () => {
    const out = run(`export const o = $state({});\nconst v = await Promise.resolve(1);`, 'x.rune.ts', server);
    expect(out).toMatch(/\$\$moduleResume\(\s*await \$\$moduleWait\(\s*Promise\.resolve\(1\)\)\)/);
  });

  it('does not mark the browser build', () => {
    const out = run(`export const o = $state({ n: 0 });`, 'x.rune.ts');
    expect(out).not.toMatch(/module(Start|End|Wait|Resume)/);
  });

  it('does not mark the script of a component, whose state a request makes', () => {
    const sfc = `<script setup lang="ts">\nimport { $state } from '@re-runes/vue';\nlet a = $state(1);\n</script>\n<template>{{ a }}</template>\n`;
    const start = sfc.indexOf('\nimport') + 1;
    const end = sfc.indexOf('</script>');
    const out = transform(sfc, 'A.vue', { ssr: true, component: true, script: { start, end, lang: 'ts' } })!.code;
    expect(out).not.toMatch(/module(Start|End|Wait|Resume)/);
    expect(out).toContain(`from '@re-runes/vue/internal/guarded'`);
  });

  it('does not mark a plain <script> block either', () => {
    const sfc = `<script lang="ts">\nimport { $state } from '@re-runes/vue';\nexport const shared = $state({ n: 1 });\n</script>\n<template>x</template>\n`;
    const start = sfc.indexOf('\nimport') + 1;
    const end = sfc.indexOf('</script>');
    const out = transform(sfc, 'A.vue', { ssr: true, script: { start, end, lang: 'ts' } })!.code;
    expect(out).not.toMatch(/module(Start|End|Wait|Resume)/);
  });
});
