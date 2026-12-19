import { describe, expect, it } from 'vitest';
import { RuneError, transform, type Target } from '../src/index.ts';

// A framework with one runtime module, and no `markRaw`, as Angular.
const one: Target = { package: '@re-runes/one', runtime: '@re-runes/one/internal', framework: 'One' };
const IMPORT = `import { $state, $derived } from '@re-runes/one';\n`;
const run = (body: string, target: Target = one) => transform(IMPORT + body, 'x.ts', { target })!.code;

describe('the target', () => {
  it('leaves a file alone that does not import its package', () => {
    expect(transform(`import { $state } from '@re-runes/vue';\nlet a = $state(1);`, 'x.ts', { target: one })).toBeNull();
  });

  it('imports every helper from the one runtime module and adds no markRaw', () => {
    const out = run(`export class C { n = $state(1); d = $derived(this.n * 2); }\nlet a = $state(1); a++; export const f = () => a;`);
    expect(out).toContain(`import { ref as $$ref, computed as $$computed } from '@re-runes/one/internal'`);
    expect(out).not.toContain('markRaw');
    expect(out).not.toContain("from 'vue'");
  });

  it('imports the helpers of the framework from its module, and marks instances when asked', () => {
    const out = run(`export class C { n = $state(1); }`, { ...one, external: { module: 'fw', names: ['ref', 'markRaw'] }, markRaw: true });
    expect(out).toContain(`from 'fw'`);
    expect(out).toContain('$$markRaw(this)');
  });

  it('names the framework in a message and in the code frame', () => {
    const code = `import { $effect } from '@re-runes/one';\n$effect.tracking();`;
    expect(() => transform(code, 'x.ts', { target: one })).toThrow(/not available in One/);
    expect(() => transform(code, 'x.ts', { target: one })).toThrow(RuneError);
  });
});

describe('$inspect.trace', () => {
  const traced: Target = { ...one, trace: true };
  const EFFECT = `import { $effect, $inspect } from '@re-runes/one';\n`;
  const trace = (body: string, target: Target = traced) => transform(EFFECT + body, 'dir/x.ts', { target })!.code;

  it('is a compile error where the framework cannot tell what made an effect run', () => {
    expect(() => trace(`$effect(() => { $inspect.trace('a'); });`, one)).toThrow(/\$inspect\.trace is not available in One/);
  });

  it('opens the function of an effect, and is labelled with its file and line when it has no label', () => {
    const out = trace(`$effect(() => {\n  $inspect.trace();\n});\n$effect.pre(() => { $inspect.trace('pre'); });`);
    expect(out).toContain(`$$trace('x.ts:3')`);
    expect(out).toContain(`$$trace('pre')`);
  });

  it('must be the first statement of such a function, with one label at most', () => {
    expect(() => trace(`$effect(() => { const a = 1; $inspect.trace('a'); });`)).toThrow(/first statement/);
    expect(() => trace(`const f = () => { $inspect.trace('a'); };`)).toThrow(/first statement/);
    expect(() => trace(`$effect(() => { $inspect.trace('a', 'b'); });`)).toThrow(/one label at most/);
  });
});

describe('a declared type of a field', () => {
  it('goes to the accessors and to the helper as its type argument', () => {
    const out = run(`export class C { log: string[] = $state([]); d: number = $derived(1); }`);
    expect(out).toContain('#log = $$ref<string[]>([])');
    expect(out).toContain('get log(): string[]');
    expect(out).toContain('set log(v: string[])');
    expect(out).toContain('#d = $$computed<number>(() => (1))');
    expect(out).toContain('get d(): number');
  });

  it('keeps an explicit type argument of the call', () => {
    const out = run(`export class C { items: string[] = $state<string[]>([]); }`);
    expect(out).toContain('$$ref<string[]>([])');
    expect(out).not.toContain('<string[]><string[]>');
  });
});

describe('transform correctness (M34)', () => {
  it('handles type wrappers around rune calls, arguments, and classes (#1)', () => {
    const out = run(
      `let n = ($state as any)(0);
n++;
let x = $state(0) as number;
x++;
let d = $derived(x) as number;
const obj = $state({ a: 1 } as { a: number });
const c = $state(1 as const);
export class Box {
  n = $state(0) as number;
  d = $derived(this.n * 2) as number;
  constructor() {
    this.n!++;
  }
}
export const read = () => [n, x, d, obj.a, c];`,
    );
    expect(out).toContain('const n = ($$ref)(0)');
    expect(out).toContain('const x = $$ref(0 as number)');
    expect(out).toContain('const d = $$computed(() => (x.value as number))');
    expect(out).toContain('const obj = $$reactive({ a: 1 } as { a: number })');
    expect(out).toContain('const c = 1 as const;');
    expect(out).toContain('#n = $$ref(0 as number)');
    expect(out).toContain('#d = $$computed(() => (this.n * 2 as number))');
    expect(out).toContain('get d()');
  });

  it('unwraps type wrappers on rune targets only (#2)', () => {
    const out = run(
      `let n: number | undefined = $state(0);
let plain: number | undefined = 0;
export const inc = () => {
  n!++;
  (n as number) = 2;
  plain!++;
  (plain as number) = 3;
  return [n, plain];
};`,
    );
    expect(out).toContain('const n: number | undefined = $$ref(0)');
    expect(out).toContain('n.value!++');
    expect(out).toContain('(n.value as number) = 2');
    expect(out).toContain('plain!++');
    expect(out).toContain('(plain as number) = 3');

    expect(() => run(`let n = $state(0); [(n as number)] = [1];`)).toThrow(
      /cannot be assigned through destructuring/,
    );
  });

  it('avoids collisions with $$ aliases (#3)', () => {
    const out = run(
      `const $$ref = 1;
const $$computed = 2;
let n = $state(0);
n++;
const d = $derived(n * 2);
export const read = () => [n, d, $$ref, $$computed];`,
    );
    expect(out).not.toMatch(/ref as \$\$ref\b/);
    expect(out).not.toMatch(/computed as \$\$computed\b/);
    expect(out).toMatch(/import \{.*ref as ([\w$]+).*\}/);
    const refAlias = /ref as ([\w$]+)/.exec(out)![1]!;
    expect(out).toContain(`const n = ${refAlias}(0)`);
  });

  it('rewrites opening and closing JSX member tags (#6)', () => {
    const out = transform(
      `${IMPORT}let ui = $state({ Button: (p: any) => p.children });
ui = { Button: (p: any) => p.children };
export const App = () => <ui.Button>hi</ui.Button>;`,
      'App.tsx',
      { target: one },
    )!.code;
    expect(out).toContain('<ui.value.Button>hi</ui.value.Button>');
  });

  it('ignores type-only imports and allows export type { derived } (#8)', () => {
    const out = transform(
      `import type * as R from '@re-runes/one';
import { type $state as S, $derived, $state } from '@re-runes/one';
let count = $state(0);
count++;
const total = $derived(count * 2);
export type { total, R, S };`,
      'a.ts',
      { target: one },
    )!.code;
    expect(out).toContain("import type * as R from '@re-runes/one'");
    expect(out).toContain('type $state as S');
    expect(out).toContain('export type { total, R, S }');
  });

  it('parses decoratorAutoAccessors and throws RuneError on accessor with rune (#9)', () => {
    const out = run(`export class A { accessor plain = 1; x = $state(0); }`);
    expect(out).toContain('accessor plain = 1');
    expect(out).toContain('#x = $$ref(0)');

    expect(() => run(`export class A { accessor x = $state(0); }`)).toThrow(RuneError);
  });

  it('rejects colliding TSParameterProperty and allows non-colliding ones (#10)', () => {
    expect(() => run(`export class A { constructor(public x: number) { this.x = $state(x); } }`)).toThrow(RuneError);
    expect(() => run(`export class A { x = $state(0); constructor(public x: number) {} }`)).toThrow(RuneError);
    const ok = run(`export class A { x = $state(0); constructor(public readonly label: string) {} }`);
    expect(ok).toContain('#x = $$ref(0)');
    expect(ok).toContain('public readonly label: string');
  });
});

describe('edge cases of classes and imports', () => {
  it('keeps a decorator of a rune field, on the getter', () => {
    const out = run(`export class C { @Input() count = $state(0); @HostBinding('class.on') public on = $state(false); }`);
    expect(out).toContain('#count = $$ref(0); @Input() get count() { return this.#count.value; } set count(v)');
    expect(out).toContain(`@HostBinding('class.on') get on()`);
    expect(out).not.toContain('public');
  });

  it('refuses a rune in a constructor that is not a plain `this.name = …`', () => {
    expect(() => run(`export class C { constructor() { this['x'] = $state(0); } }`)).toThrow(RuneError);
    expect(() => run(`export class C { x: any; constructor() { this.x ??= $state(0); } }`)).toThrow(RuneError);
  });

  it('leaves the private field of a nested class alone when it has the same name', () => {
    const out = run(`export class A { #x = $state(0); read() { return this.#x; } make() { return class B { #x = 1; get() { return this.#x; } }; } }`);
    expect(out).toContain('read() { return this.#x.value; }');
    expect(out).toContain('get() { return this.#x; }');
  });

  it('rewrites a private field that is read through an optional chain', () => {
    const out = run(`export class C { #x = $state(0); same(o?: C) { return o?.#x === this.#x; } }`);
    expect(out).toContain('o?.#x.value === this.#x.value');
  });

  it('takes a rune that is imported under another name', () => {
    const code = `import { $state as s, $derived as d, $effect as e } from '@re-runes/one';\nlet n = s(0);\nn++;\nconst twice = d(n * 2);\nconst by = d.by(() => n);\ne.pre(() => {});`;
    const out = transform(code, 'x.ts', { target: one })!.code;
    expect(out).toContain('const n = $$ref(0)');
    expect(out).toContain('n.value++');
    expect(out).toContain('$$computed(() => (n.value * 2))');
    expect(out).toContain('$$computed(() => n.value)');
    expect(out).toContain('$$effectPre(');
  });

  it('labels a trace in a file whose name has a quote', () => {
    const code = `import { $effect, $inspect } from '@re-runes/one';\n$effect(() => { $inspect.trace(); });`;
    const out = transform(code, "it's.ts", { target: { ...one, trace: true } })!.code;
    expect(out).toContain(`$$trace('it\\'s.ts:2')`);
  });

  it('keeps the type of a rune variable in a typeof query, not the type of its handle', () => {
    const out = run(`let n = $state(0);\nn++;\nexport type N = typeof n;\nlet r = $state.raw({ a: 1 });\nr = { a: 2 };\nexport type A = typeof r.a;\nlet d = $derived(n * 2);\nexport type D = typeof d;`);
    expect(out).toContain('export type N = typeof n.value;');
    expect(out).toContain('export type A = typeof r.value.a;');
    expect(out).toContain('export type D = typeof d.value;');
  });
});
