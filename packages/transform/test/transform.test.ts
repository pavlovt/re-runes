import { parse } from '@babel/parser';
import ts from 'typescript';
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

  it('refuses a rune field that reads a parameter property while the fields are set (NG-8)', () => {
    const fail = (body: string) => expect(() => run(body)).toThrow(/reads this\.svc before it is set.*constructor.*inject\(\)/s);
    for (const modifier of ['private', 'protected', 'public', 'readonly', 'private readonly']) {
      fail(`export class A { count = $state(this.svc.start); constructor(${modifier} svc: Svc) {} }`);
    }
    fail(`export class A { #n = $state(this.svc.start); constructor(private svc: Svc) {} }`);
    fail(`export class A { n = $state.raw({ s: this.svc }); constructor(private svc: Svc = new Svc()) {} }`);
    fail(`export class A { n = $state(this?.svc.start); constructor(private svc: Svc) {} }`);
    // The error has a code frame at the read.
    expect(() => run(`export class A { count = $state(this.svc.start); constructor(private svc: Svc) {} }`)).toThrow(/x\.ts:\d+:\d+\n[\s\S]*\^/);
  });

  it('accepts what the constructor sets, a plain field, a parameter without a modifier, and a lazy read', () => {
    const ok = (body: string) => expect(() => run(body)).not.toThrow();
    ok(`export class A { count; constructor(private svc: Svc) { this.count = $state(this.svc.start); } }`);
    ok(`export class A { other = 1; count = $state(this.other); constructor(private svc: Svc) {} }`);
    ok(`export class A { count = $state(svc.start); constructor(svc: Svc) {} }`);
    ok(`export class A { count = $state(this.svc); constructor(svc: Svc) {} }`);
    // Read when it is called, or when the value is first needed: after the constructor has set it.
    ok(`export class A { f = $state(() => this.svc.start); constructor(private svc: Svc) {} }`);
    ok(`export class A { d = $derived(this.svc.start); e = $derived.by(() => this.svc.start); constructor(private svc: Svc) {} }`);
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

  // Babel's scope lists no reference under a type annotation, so these were left as the type of the handle.
  it('keeps the type of a rune variable in a typeof of an annotation, a parameter, a return type and a declare', () => {
    const out = run(
      `let n = $state(0);\nconst a: typeof n = 1;\nfunction r(): typeof n { return n; }\nexport const set = (v: typeof n) => { n = v + a + r(); };\ndeclare const other: typeof n;\nlet last: typeof n | undefined;\nconst list: Array<typeof n> = [];`,
    );
    expect(out).toContain('const a: typeof n.value = 1;');
    expect(out).toContain('function r(): typeof n.value { return n.value; }');
    expect(out).toContain('(v: typeof n.value) => { n.value = v + a + r(); }');
    expect(out).toContain('declare const other: typeof n.value;');
    expect(out).toContain('let last: typeof n.value | undefined;');
    expect(out).toContain('const list: Array<typeof n.value> = [];');
  });

  it('keeps the type of a member, a derived and a raw state in a typeof of an annotation', () => {
    const out = run(
      `let user = $state({ name: 'a' });\nuser = { name: 'b' };\nlet r = $state.raw({ a: 1 });\nr = { a: 2 };\nconst d = $derived(r.a * 2);\nexport function f(name: typeof user.name, a: typeof r.a): typeof d { return d + a + name.length; }`,
    );
    expect(out).toContain('(name: typeof user.value.name, a: typeof r.value.a): typeof d.value {');
  });

  it('leaves a typeof of a name that shadows a rune variable', () => {
    const out = run(`let n = $state(0);\nn++;\nexport function f(n: string): typeof n { const m: typeof n = n; return m; }`);
    expect(out).toContain('export function f(n: string): typeof n { const m: typeof n = n; return m; }');
  });

  it('leaves a typeof of a state that is never assigned, which is the value itself', () => {
    const out = run(`const o = $state({ a: 1 });\nexport function f(): typeof o { return o; }`);
    expect(out).toContain('export function f(): typeof o { return o; }');
  });
});

// ---- the audit of 0.13.0: what the compiler takes from people (TR-1 to TR-9) ----

/** The output must parse, with Babel and with the TypeScript parser, decorators included. */
function parses(code: string): string {
  parse(code, { sourceType: 'module', plugins: ['typescript', 'decorators-legacy'] });
  const out = ts.transpileModule(code, { reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2022, experimentalDecorators: true } });
  const errors = (out.diagnostics ?? []).map((d) => `TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
  expect(errors).toEqual([]);
  return code;
}

const RUNTIME = `declare module '@re-runes/one/internal' {
  export interface Handle<T> { value: T }
  export function ref<T>(initial: T): Handle<T>;
  export function shallowRef<T>(initial: T): Handle<T>;
  export function reactive<T extends object>(initial: T): T;
  export function computed<T>(fn: () => T): { readonly value: T };
  export function writableDerived<T>(fn: () => T): Handle<T>;
  export function snapshot<T>(value: T): T;
  export function inspect(read: () => unknown[], log?: (type: 'init' | 'update', ...values: unknown[]) => void): void;
}`;

/** What the TypeScript compiler says of the output under `strict` and `noImplicitOverride`, which `ng new` sets. */
function typeErrors(code: string): string[] {
  const files: Record<string, string> = { '/test/x.ts': code, '/test/runtime.d.ts': RUNTIME };
  const options: ts.CompilerOptions = {
    strict: true,
    noImplicitOverride: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    noEmit: true,
    skipLibCheck: true,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists, readFile } = host;
  host.getSourceFile = (name, ...rest) => (name in files ? ts.createSourceFile(name, files[name]!, rest[0]) : getSourceFile.call(host, name, ...rest));
  host.fileExists = (name) => name in files || fileExists.call(host, name);
  host.readFile = (name) => files[name] ?? readFile.call(host, name);
  const program = ts.createProgram(['/test/x.ts', '/test/runtime.d.ts'], options, host);
  return ts.getPreEmitDiagnostics(program).map((d) => `TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
}

const RAW: Target = { ...one, external: { module: 'fw', names: ['ref', 'markRaw'] }, markRaw: true };
const IMPORT_ALL = `import { $state, $derived, $effect, $inspect } from '@re-runes/one';\n`;
const all = (body: string, target: Target = one, options: { component?: boolean } = {}) =>
  parses(transform(IMPORT_ALL + body, 'x.ts', { target, ...options })!.code);

describe('code without semicolons (TR-1)', () => {
  it('puts a semicolon before the accessors of a field that is followed by a field', () => {
    const out = all(`export class C {\n  count = $state(0)\n  other = 1\n}`);
    expect(out).toContain('#count = $$ref(0); get count()');
  });

  it('puts a semicolon before the accessors of a field that is followed by a method', () => {
    const out = all(`export class C {\n  count = $state(0)\n  inc() { this.count++ }\n}`);
    expect(out).toContain('#count = $$ref(0); get count()');
  });

  it('keeps the semicolon of a field that has one, once', () => {
    const out = all(`export class C {\n  count = $state(0);\n}`);
    expect(out).toContain('#count = $$ref(0); get count()');
    expect(out).not.toContain(';;');
  });

  it('puts a semicolon before markRaw after a super() that has none', () => {
    const out = all(`class B {}\nexport class C extends B {\n  count = $state(0)\n  constructor() {\n    super()\n    this.count = 1\n  }\n}`, RAW);
    expect(out).toContain('super(); $$markRaw(this);');
    const one = all(`class B {}\nexport class D extends B {\n  count = $state(0)\n  constructor() { super() }\n}`, RAW);
    expect(one).toContain('super(); $$markRaw(this); }');
  });
});

describe('code without semicolons, with a type wrapper on the value (TR-1)', () => {
  it('puts the accessors after a field whose value has as T, !, or satisfies, with and without a decorator or modifier', () => {
    const out = all(
      `let tag = $state('x');\ntag = 'y';\nexport class C {\n  n = $state(1)\n  x = $state(0) as number\n  y = 1\n  d = $derived(this.n + 1)!\n  e = $state(2) satisfies number\n  private p = $state(0) as number\n  @Dec(tag) private q = $derived(this.n)!\n  @Dec(tag) r = $state(0) as number\n  inc() { this.x++ }\n}`,
    );
    expect(out).toContain('#x = $$ref(0 as number); get x()');
    expect(out).toContain('#d = $$computed(() => ((this.n + 1)!)); get d()');
    expect(out).toContain('#e = $$ref(2 satisfies number); get e()');
    expect(out).toContain('#p = $$ref(0 as number); private get p()');
    expect(out).toMatch(/#q = \$\$computed\(\(\) => \(this\.n!\)\); @Dec\(tag\.value\) private get q\(\)/);
    expect(out).toContain('#r = $$ref(0 as number); @Dec(tag.value) get r()');
    expect(out).toContain('y = 1');
  });
});

describe('$inspect (TR-2)', () => {
  it('keeps a function that reads state, and a $state.snapshot, in the callback of .with', () => {
    const out = all(`let a = $state(0);\nlet b = $state(1);\na++;\nb++;\n$inspect(a).with((type, v) => console.log(type, v, b, $state.snapshot(a)));`);
    expect(out).toContain('$$inspect(() => [a.value], (type, v) => console.log(type, v, b.value, $$snapshot(a.value)));');
  });

  it('takes a trailing comma in the arguments', () => {
    const out = all(`let a = $state(0);\na++;\n$inspect(a,).with(console.log);`);
    expect(out).toContain('$$inspect(() => [a.value], console.log);');
  });

  it('takes .with after a call with no arguments', () => {
    const out = all(`$inspect().with(console.log);`);
    expect(out).toContain('$$inspect(() => [], console.log);');
  });

  it('takes a space before the parenthesis', () => {
    const out = all(`let a = $state(0);\na++;\n$inspect (a);`);
    expect(out).toContain('$$inspect (() => [a.value]);');
  });

  it('takes a space before the parenthesis when there are no arguments', () => {
    const out = all(`$inspect ();\n$inspect();`);
    expect(out).toContain('$$inspect (() => []);');
    expect(out).toContain('$$inspect(() => []);');
  });

  it('refuses .with that is not called, and leaves the call around it alone', () => {
    expect(() => all(`let a = $state(0);\na++;\nfoo($inspect(a).with);`)).toThrow(RuneError);
    expect(() => all(`let a = $state(0);\na++;\nfoo($inspect(a).with, 1);`)).toThrow(RuneError);
  });

  it('refuses .with with no function', () => {
    expect(() => all(`$inspect(1).with();`)).toThrow(/needs a function/);
  });
});

describe('a decorator that reads a rune (TR-3)', () => {
  it('moves the decorator to the getter with what was done to it', () => {
    const out = all(`let tag = $state('x');\ntag = 'y';\nexport class C {\n  @Dec(tag) count = $state(0);\n  @Dec(tag)\n  protected other = $state(1);\n}`);
    expect(out).toContain('#count = $$ref(0); @Dec(tag.value) get count()');
    expect(out).toMatch(/#other = \$\$ref\(1\); @Dec\(tag\.value\)\s+protected get other\(\)/);
    expect(out).not.toContain('tag.value#');
  });
});

describe('markRaw after every super() (TR-5)', () => {
  it('follows a super() that is in a branch, and each of them', () => {
    const out = all(`class B { constructor(x?: number) {} }\nexport class C extends B {\n  n = $state(0);\n  constructor(flag: boolean) {\n    if (flag) super(1); else super(2);\n  }\n}`, RAW);
    expect(out).toContain('if (flag) (super(1), $$markRaw(this)); else (super(2), $$markRaw(this));');
  });

  it('follows a super() that is an expression, and one that is in an arrow function', () => {
    const out = all(`class B { constructor(x?: number) {} }\nexport class C extends B {\n  n = $state(0);\n  constructor(flag: boolean) {\n    const init = () => super(3);\n    flag ? init() : super(1);\n  }\n}`, RAW);
    expect(out).toContain('() => (super(3), $$markRaw(this))');
    expect(out).toContain('(super(1), $$markRaw(this))');
  });

  it('leaves out a class and a function inside the constructor', () => {
    const out = all(
      `class B { constructor(x?: number) {} }\nexport class C extends B {\n  n = $state(0);\n  constructor() {\n    super();\n    const f = function () { return class Z extends B { constructor() { super(); } }; };\n    f();\n  }\n}`,
      RAW,
    );
    expect(out.match(/\$\$markRaw\(this\)/g)).toHaveLength(1);
    expect(out).toContain('super(); $$markRaw(this);');
    expect(out).toContain('constructor() { super(); } }');
  });

  it('does not join the line before in code without semicolons: a switch case, and a statement that starts with it', () => {
    const out = all(
      `class B {}\nexport class C extends B {\n  n = $state(0)\n  constructor(k: number) {\n    console.log(k)\n    switch (k) {\n      case 1:\n        console.log(k)\n        super()\n        break\n      default:\n        console.log(k)\n        super(), console.log(k)\n    }\n  }\n}`,
      RAW,
    );
    expect(out).toContain('super(); $$markRaw(this);');
    expect(out).toContain('console.log(k)\n        ;(super(), $$markRaw(this)), console.log(k)');
    const parsed = parse(out, { sourceType: 'module', plugins: ['typescript'] });
    expect(parsed.errors ?? []).toEqual([]);
  });

  it('keeps what it did for a constructor with no super(), and for a class with no constructor', () => {
    const own = all(`export class C {\n  n = $state(0);\n  constructor() { console.log(1); }\n}`, RAW);
    expect(own).toContain('constructor() { $$markRaw(this); console.log(1); }');
    const none = all(`class B {}\nexport class C extends B {\n  n = $state(0);\n}`, RAW);
    expect(none).toContain('constructor(...args) { super(...args); $$markRaw(this); }');
    const plain = all(`export class C {\n  n = $state(0);\n}`, RAW);
    expect(plain).toContain('constructor() { $$markRaw(this); }');
  });
});

describe('a type wrapper that is moved (TR-6)', () => {
  it('keeps the precedence of the argument of $derived and $state', () => {
    const out = all(`let a = $state(1);\nlet b = $state(2);\na++;\nb++;\nconst d = $derived(a + b)!;\nconst e = $derived(a ? 1 : 2) as number;\nlet x = $state(a ? 1 : 2) as number;\nx++;`);
    expect(out).toContain('$$computed(() => ((a.value + b.value)!))');
    expect(out).toContain('$$computed(() => ((a.value ? 1 : 2) as number))');
    expect(out).toContain('$$ref((a.value ? 1 : 2) as number)');
  });

  it('keeps the precedence in a class field too, and of an argument that has its own parentheses', () => {
    const out = all(`export class C {\n  n = $state(1);\n  d = $derived(this.n > 1 ? 1 : 2)!;\n  s = $state((1, 2)) as number;\n}`);
    expect(out).toContain('#d = $$computed(() => ((this.n > 1 ? 1 : 2)!))');
    expect(out).toContain('#s = $$ref(((1, 2) as number))');
  });

  it('does not add parentheses that it does not need', () => {
    const out = all(`export class C {\n  n = $state(1);\n  d = $derived(this.n * 2) as number;\n  m = $state(this.n.toFixed())!;\n}`);
    expect(out).toContain('#d = $$computed(() => (this.n * 2 as number))');
    expect(out).toContain('#m = $$ref(this.n.toFixed()!)');
  });

  it('moves the wrapper of a call with no argument, and widens an explicit type', () => {
    const out = all(`let b = $state(1);\nb++;\nlet c = $state() as typeof b | undefined;\nc = 1;\nexport class C {\n  f = $state() as typeof b | undefined;\n  g = <number | undefined>$state();\n}\nexport const r = () => [b, c];`);
    expect(out).toContain('const c = $$ref(undefined as typeof b.value | undefined);');
    expect(out).toContain('#f = $$ref(undefined as typeof b.value | undefined);');
    expect(out).toContain('#g = $$ref(<number | undefined>undefined);');
  });

  it('keeps a type query in the wrapper pointing at the value', () => {
    const out = all(`let b = $state(1);\nb++;\nlet c = $state(0) as typeof b;\nc++;\nexport const f = () => [b, c];`);
    expect(out).toContain('$$ref(0 as typeof b.value)');
  });
});

describe('let d = $derived(...) in <script setup> (TR-4)', () => {
  it('is writable, as a let that holds $state is, and a const is not', () => {
    const out = all(`let d = $derived(1 + 1);\nconst e = $derived(2 + 2);\nexport const f = () => [d, e];`, one, { component: true });
    expect(out).toContain('const d = $$writableDerived(() => (1 + 1))');
    expect(out).toContain('const e = $$computed(() => (2 + 2))');
  });
});

describe('private and other derived fields that the class writes (TR-7)', () => {
  const derived = (members: string) => all(`export class C {\n  n = $state(1);\n  d = $derived(this.n * 2);\n${members}\n}`);

  it('makes a private #d writable when the class assigns this.#d', () => {
    const out = all(`export class C {\n  n = $state(1);\n  #d = $derived(this.n * 2);\n  set() { this.#d = 5; }\n  get v() { return this.#d; }\n}`);
    expect(out).toContain('#d = $$writableDerived(() => (this.n * 2))');
    expect(out).toContain('this.#d.value = 5');
    expect(out).toContain('return this.#d.value');
  });

  it('does not take a write of a public d for a private #d, nor the other way', () => {
    const out = all(`export class C {\n  n = $state(1);\n  #d = $derived(this.n * 2);\n  d = 0;\n  e = $derived(this.n * 3);\n  #f = 0;\n  set() { this.d = 5; this.#f = 6; }\n}`);
    expect(out).toContain('#d = $$computed(() => (this.n * 2))');
    expect(out).toContain('#e = $$computed(() => (this.n * 3))');
    const both = all(`export class C {\n  n = $state(1);\n  #d = $derived(this.n * 2);\n  e = $derived(this.n * 3);\n  set() { this.#d = 5; }\n}`);
    expect(both).toContain('#d = $$writableDerived(() => (this.n * 2))');
    expect(both).toContain('#e = $$computed(() => (this.n * 3))');
  });

  it('makes d writable when the class assigns this.d = $state.snapshot(x)', () => {
    const out = derived(`  reset(x: number) { this.d = $state.snapshot(x); }`);
    expect(out).toContain('#d = $$writableDerived');
    expect(out).toContain('set d(v)');
  });

  it('does not take a write in a nested class or in a function with a this of its own', () => {
    const out = derived(`  make() { return class { d = 1; set() { this.d = 2; } }; }\n  fn() { return function (this: { d: number }) { this.d = 3; }; }\n  obj() { return { m() { this.d = 4; } }; }`);
    expect(out).toContain('#d = $$computed');
    expect(out).not.toContain('set d(v)');
  });

  it('does take a write in an arrow function, and by ++', () => {
    const out = derived(`  go() { return () => { this.d++; }; }`);
    expect(out).toContain('#d = $$writableDerived');
  });

  it('takes a write by destructuring and in a for loop head', () => {
    for (const write of [`({ a: this.d } = obj)`, `[this.d] = [1]`, `({ ...this.d } = obj)`, `[...this.d] = [1]`, `({ a: this.d = 1 } = obj)`, `for (this.d of [1]) {}`, `for (this.d in {}) {}`]) {
      const out = derived(`  go(obj: any) { ${write}; }`);
      expect(out, write).toContain('#d = $$writableDerived');
    }
  });
});

describe('modifiers and types of a field (TR-8)', () => {
  const base = `class B {\n  get x(): number { return 0; }\n  set x(v: number) {}\n  protected get p(): number { return 0; }\n  protected set p(v: number) {}\n}\n`;

  it('moves override, private and protected to the accessors, and the output type-checks', () => {
    const out = all(
      `${base}export class C extends B {\n  override x = $state(0);\n  protected override p = $state(2);\n  private y = $state(1);\n  public z = $state(3);\n  get sum() { return this.x + this.p + this.y + this.z; }\n}\nexport const bad = new C().y;`,
    );
    expect(out).toContain('#x = $$ref(0); override get x()');
    expect(out).toContain('override set x(v)');
    expect(out).toContain('protected override get p()');
    expect(out).toContain('private get y()');
    expect(out).toContain('private set y(v');
    expect(out).toContain('get z()');
    expect(out).not.toContain('public');
    // Only the read of a private y is left: that is an error, so a private field stays private.
    expect(typeErrors(out).map((e) => e.slice(0, 7))).toEqual(['TS2341 ']);
  });

  it('type-checks an optional field, which is a number or undefined', () => {
    const out = all(`export class C {\n  a?: number = $state();\n  f?: () => void = $state();\n}\nconst c = new C();\nc.a = 1;\nc.a = undefined;\nc.f = () => {};\nexport const n: number | undefined = c.a;`);
    expect(out).toContain('#a = $$ref<number | undefined>(undefined)');
    expect(out).toContain('get a(): number | undefined');
    expect(out).toContain('#f = $$ref<(() => void) | undefined>(undefined)');
    expect(out).not.toMatch(/#\w[?!]/);
    expect(typeErrors(out)).toEqual([]);
  });

  it('type-checks $state<T>() with no argument, for a variable and a field', () => {
    const out = all(
      `let a = $state<number>();\na = 1;\nexport const read = () => a;\nexport class C {\n  x = $state<string>();\n  y = $state.raw<() => void>();\n}\nconst c = new C();\nc.x = 'a';\nc.x = undefined;`,
    );
    expect(out).toContain('$$ref<number | undefined>(undefined)');
    expect(out).toContain('#x = $$ref<string | undefined>(undefined)');
    expect(out).toContain('$$shallowRef<(() => void) | undefined>(undefined)');
    expect(typeErrors(out)).toEqual([]);
  });

  it('type-checks a definite field with a value', () => {
    const out = all(`export class C {\n  b!: number = $state(0);\n}\nconst c = new C();\nc.b = 2;`);
    expect(out).toContain('#b = $$ref<number>(0)');
    expect(out).not.toMatch(/#\w[?!]/);
    expect(typeErrors(out)).toEqual([]);
  });

  it('type-checks fields that the constructor sets, with a type of any kind, also a private one', () => {
    const out = all(
      `export class C {\n  c: number | string;\n  private d?: string;\n  #e: number[];\n  constructor() { this.c = $state(0); this.d = $state(); this.#e = $state([]); }\n  get all() { return [this.c, this.d, this.#e]; }\n}\nconst c = new C();\nc.c = 'x';`,
    );
    expect(out).toContain('this.#e = $$ref<number[]>([])');
    expect(typeErrors(out)).toEqual([]);
  });

  it('keeps the type of a field that the constructor sets, on the accessors and the helper', () => {
    const out = all(`export class C {\n  x: number;\n  private readonly y: string[];\n  constructor() { this.x = $state(0); this.y = $state([]); }\n}`);
    expect(out).toContain('get x(): number');
    expect(out).toContain('set x(v: number)');
    expect(out).toContain('this.#x = $$ref<number>(0)');
    expect(out).toContain('private get y(): string[]');
    expect(out).toContain('this.#y = $$ref<string[]>([])');
    expect(typeErrors(out)).toEqual([]);
  });

  it('is an error to hold the same field in a declaration and in the constructor', () => {
    expect(() => all(`export class C {\n  x = $state(0);\n  constructor() { this.x = $state(1); }\n}`)).toThrow(/x.*(twice|both)/);
    expect(() => all(`export class C {\n  constructor() { this.x = $state(1); this.x = $state(2); }\n}`)).toThrow(RuneError);
  });

  it('drops readonly, which cannot go on an accessor', () => {
    const out = all(`export class C {\n  readonly x = $state(0);\n}`);
    expect(out).not.toContain('readonly');
    expect(typeErrors(out)).toEqual([]);
  });
});

describe('edge cases of runes and files (TR-9)', () => {
  it('rewrites $state.snapshot used as a value, and refuses any other rune that is not called', () => {
    const out = all(`const items = $state([{ a: 1 }]);\nexport const c = items.map($state.snapshot);`);
    expect(out).toContain('items.map($$snapshot)');
    expect(out).toContain('snapshot as $$snapshot');
    for (const body of [`export const s = $state;`, `export const r = [1].map($derived);`, `export const f = $state?.(0);`, `export const g = $state.raw;`, `export const h = $state.foo.bar(1);`]) {
      expect(() => all(body), body).toThrow(RuneError);
    }
    expect(() => all(`export const f = (x: number) => $state.snapshot(x);`)).not.toThrow();
  });

  it('keeps a default import next to the runes', () => {
    const only = all(`import def from '@re-runes/one';\nlet a = $state(0);\na++;\nconsole.log(def, a);`);
    expect(only).toContain(`import def from '@re-runes/one';`);
    const code = `import def, { $state, type Other } from '@re-runes/one';\nlet a = $state(0);\na++;\nconsole.log(def, a);`;
    const out = parses(transform(code, 'x.ts', { target: one })!.code);
    expect(out).toContain(`import def, { type Other } from '@re-runes/one';`);
    const bare = parses(transform(`import def, { $state } from '@re-runes/one';\nlet a = $state(0);\na++;\nconsole.log(def, a);`, 'x.ts', { target: one })!.code);
    expect(bare).toContain(`import def from '@re-runes/one';`);
  });

  it('keeps a shebang and directives first', () => {
    const shebang = parses(transform(`#!/usr/bin/env node\n${IMPORT}let a = $state(0);\na++;`, 'x.ts', { target: one })!.code);
    expect(shebang.startsWith('#!/usr/bin/env node\n')).toBe(true);
    const client = parses(transform(`'use client';\n${IMPORT}let a = $state(0);\na++;`, 'x.ts', { target: one })!.code);
    expect(client.startsWith(`'use client';`)).toBe(true);
    const bare = parses(transform(`#!/usr/bin/env node\n'use strict'\n"use client"\n${IMPORT}let a = $state(0);\na++;`, 'x.ts', { target: one })!.code);
    const program = parse(bare, { sourceType: 'module', plugins: ['typescript'] }).program;
    expect(program.interpreter?.value).toBe('/usr/bin/env node');
    expect(program.directives.map((d) => d.value.value)).toEqual(['use strict', 'use client']);
    expect(program.body[0]?.type).toBe('ImportDeclaration');
    // The lines stay where they were.
    expect(bare.split('\n').length).toBe(`#!/usr/bin/env node\n'use strict'\n"use client"\n${IMPORT}let a = $state(0);\na++;`.split('\n').length);
  });

  it('escapes a newline in the file name of $inspect.trace()', () => {
    const code = `import { $effect, $inspect } from '@re-runes/one';\n$effect(() => { $inspect.trace(); });`;
    const out = parses(transform(code, 'a\nb\r\u2028c\u2029d.ts', { target: { ...one, trace: true } })!.code);
    expect(out).toContain(`$$trace('a\\nb\\r\\u2028c\\u2029d.ts:2')`);
  });
});

describe('moduleMarkers: the body of a file is module code', () => {
  const marked: Target = { ...one, moduleMarkers: true };
  const mark = (body: string, target: Target = marked, name = 'x.ts') => parses(transform(IMPORT + body, name, { target })!.code);
  const lines = (code: string) => code.split('\n');

  it('adds nothing without the flag', () => {
    const out = run(`export const a = $state(1);\nexport const b = await f();`);
    expect(out).not.toContain('moduleStart');
    expect(out).not.toContain('moduleEnd');
  });

  it('starts after the generated import on the first line, and ends with a statement of its own', () => {
    const code = IMPORT + `export const plain = 1;\nexport const a = $state({ n: 1 });\n// c`;
    const out = parses(transform(code, 'x.ts', { target: marked })!.code);
    expect(lines(out)[0]).toMatch(/import \{[^}]*moduleStart as \$\$moduleStart[^}]*\} from '@re-runes\/one\/internal'; (.*; )?\$\$moduleStart\(\); $/);
    expect(out).toMatch(/\n;\$\$moduleEnd\(\);\n$/);
    // The end is not in the comment; the lines before it stay.
    expect(lines(out)[1]).toBe(lines(code)[1]);
    const program = parse(out, { sourceType: 'module', plugins: ['typescript'] }).program;
    const last = program.body[program.body.length - 1]!;
    expect(last.type).toBe('ExpressionStatement');
    expect(out.slice(last.start!, last.end!)).toBe('$$moduleEnd();');
  });

  it('keeps a shebang and directives first', () => {
    const source = `#!/usr/bin/env node\n'use client'\n${IMPORT}export const a = $state(1);`;
    const out = parses(transform(source, 'x.ts', { target: marked })!.code);
    const program = parse(out, { sourceType: 'module', plugins: ['typescript'] }).program;
    expect(out.startsWith('#!/usr/bin/env node\n')).toBe(true);
    expect(program.directives.map((d) => d.value.value)).toEqual(['use client']);
    expect(program.body[0]?.type).toBe('ImportDeclaration');
    expect(program.body[1]?.type).toBe('ExpressionStatement');
    expect(out.indexOf('$$moduleStart(); ')).toBeGreaterThan(out.indexOf(`'use client'`));
  });

  it('wraps a top-level await, wherever it is', () => {
    const out = mark(`export const s = $state({ v: await f() });\nawait f();\nconst o = { y: 0 };\no.y = await f();\nconst z = (await g()) + (await h());`);
    expect(out).toContain('$$reactive({ v: $$moduleResume(await $$moduleWait( f())) })');
    expect(out).toContain('\n$$moduleResume(await $$moduleWait( f()));\n');
    expect(out).toContain('o.y = $$moduleResume(await $$moduleWait( f()));');
    expect(out).toContain('($$moduleResume(await $$moduleWait( g()))) + ($$moduleResume(await $$moduleWait( h())))');
    expect((out.match(/\$\$moduleResume\(await/g) ?? []).length).toBe(5);
  });

  it('does not wrap an await in a function', () => {
    const out = mark(`export async function f() { await g(); }\nexport const h = async () => await g();\nexport class C { async m() { for await (const x of y) x; } }`);
    expect(out).not.toMatch(/moduleResume\(await/);
    expect(out).not.toMatch(/\$\$moduleEnd\(y\)/);
    expect(out.match(/\$\$moduleStart\(\)/g)).toHaveLength(1);
  });

  describe('for await', () => {
    it('with a statement as its body', () => {
      const out = mark(`for await (const x of y) use(x);\nafter();`);
      expect(out).toContain('try { for await (const x of $$moduleEnd(y)) { $$moduleStart(); try { use(x); } finally { $$moduleEnd(); } } } finally { $$moduleStart(); }\nafter();');
    });

    it('with a block as its body', () => {
      const out = mark(`for await (const x of (y)) {\n  use(x);\n}\nafter();`);
      expect(out).toContain('try { for await (const x of ($$moduleEnd(y))) { $$moduleStart(); try {\n  use(x);\n} finally { $$moduleEnd(); } } } finally { $$moduleStart(); }\nafter();');
    });

    it('under an if, as a statement of its own', () => {
      const out = mark(`if (c) for await (const x of y) use(x);\nelse other();`);
      expect(out).toContain('if (c) try { for await (const x of $$moduleEnd(y)) { $$moduleStart(); try { use(x); } finally { $$moduleEnd(); } } } finally { $$moduleStart(); }\nelse other();');
    });

    it('under a label, the whole labeled statement is the unit', () => {
      const out = mark(`outer: for await (const x of y) { for (const z of x) if (z) continue outer; }\nafter();`);
      expect(out).toContain('try { outer: for await (const x of $$moduleEnd(y)) {');
      expect(out).toMatch(/\} finally \{ \$\$moduleStart\(\); \}\nafter\(\);/);
      const nested = mark(`if (c) a: b: for await (const x of y) use(x);`);
      expect(nested).toContain('if (c) try { a: b: for await');
    });

    it('goes on in the body however the loop is left', () => {
      // The start after the loop is in a `finally`, so a `break outer` or a throw reaches it.
      const out = mark(`outer: for (const a of xs) { for await (const b of ys) { break outer; } }\nafter();`);
      expect(out).toContain('{ try { for await (const b of $$moduleEnd(ys))');
      expect(out).toContain('} finally { $$moduleStart(); } }\nafter();');
    });

    it('waits for an await in its head, and keeps comments in the head', () => {
      const out = mark(`for await (const x of (await f() /* c ) */) /* d */) use(x);`);
      expect(out).toContain('of ($$moduleEnd($$moduleResume(await $$moduleWait( f()))) /* c ) */) /* d */)');
    });

    it('keeps a sequence as one argument', () => {
      expect(mark(`for await (const x of (a, b)) use(x);`)).toContain('of ($$moduleEnd((a, b)))');
    });
  });

  it('refuses an await in a computed method key, and an await using', () => {
    const refused = (body: string) => () => transform(IMPORT + body, 'x.ts', { target: marked });
    expect(refused(`class A { [await k]() {} }`)).toThrow(/computed key.*before the class or the object/);
    expect(refused(`const o = { [await k]() {} };`)).toThrow(RuneError);
    expect(refused(`const o = { async *[(await k, 'm')]() {} };`)).toThrow(RuneError);
    expect(refused(`{ await using r = f(); use(r); }`)).toThrow(/await using/);
    expect(refused(`await using r = f();`)).toThrow(RuneError);
    // Not at the top level, or without the flag, or not a key that waits.
    expect(refused(`async function f() { await using r = g(); const o = { [await k]() {} }; }`)).not.toThrow();
    expect(refused(`class A { async [k]() { return await 1; } async m() { await 2; } }`)).not.toThrow();
    expect(transform(IMPORT + `class A { [await k]() {} }`, 'x.ts', { target: one })).not.toBeNull();
  });

  it('is not emitted for a script of another file, or for a component', () => {
    const code = `<script setup>\n${IMPORT}const a = $state(1);\n</script>`;
    const start = code.indexOf('\n') + 1;
    const end = code.indexOf('</script>');
    const script = transform(code, 'x.vue', { target: marked, script: { start, end, lang: 'ts' } })!.code;
    expect(script).not.toContain('moduleStart');
    const component = transform(IMPORT + `const a = $state(1);`, 'x.ts', { target: marked, component: true })!.code;
    expect(component).not.toContain('moduleStart');
  });

  it('names the helpers apart from a binding of the file', () => {
    const out = mark(`const $$moduleStart = 1;\nexport const a = $state({ n: $$moduleStart });\nawait f();`);
    expect(out).toContain('moduleStart as $$moduleStart2');
    expect(out).toContain('$$moduleStart2(); ');
    expect(out).toContain('$$moduleResume(await $$moduleWait( f()))');
    expect(out).toContain('const $$moduleStart = 1;');
  });

  it('marks a file that imports only the reactivity of the package', () => {
    const code = `import { ReactiveMap } from '@re-runes/one/reactivity';\nexport const m = new ReactiveMap();\nawait f();`;
    const out = parses(transform(code, 'x.ts', { target: marked })!.code);
    expect(out).toContain(`import { moduleStart as $$moduleStart, moduleEnd as $$moduleEnd } from '@re-runes/one/internal'; $$moduleStart(); import { ReactiveMap }`.slice(0, 0));
    expect(lines(out)[0]).toMatch(/^import \{.*\} from '@re-runes\/one\/internal'; \$\$moduleStart\(\); import \{ ReactiveMap \}/);
    expect(out).toContain('$$moduleResume(await $$moduleWait( f()))');
    expect(out).toMatch(/\n;\$\$moduleEnd\(\);\n$/);
    // Without the flag, or with another import of the package, the file is left alone.
    expect(transform(code, 'x.ts', { target: one })).toBeNull();
    expect(transform(`import { x } from '@re-runes/one';\nexport const m = x;`, 'x.ts', { target: marked })).toBeNull();
    expect(transform(`import { x } from '@re-runes/one/server';\nexport const m = x;`, 'x.ts', { target: marked })).toBeNull();
  });

  it('gives output that parses with the markers around other rewrites', () => {
    mark(`export class C { n = $state(1); d = $derived(this.n); }\nconst a = $state(<number>await f());\nconst b = $state((await f()) as number);\nconst c = $state(await f() as number);\nconst d = ($state(await f()) as number);\nawait await g();\nexport default () => a + b + c + d`);
    mark(`const a = $state(0)\nawait f()\nfor await (const x of y) a++\nexport default class {}`);
  });
});

describe('a spread argument to a rune', () => {
  it.each([
    ['$state(...a)', 'const a = [1]; let x = $state(...a);'],
    ['$derived(...a)', 'const a = [1]; let x = $derived(...a);'],
  ])('%s is a RuneError, not a Babel TypeError', (_name, body) => {
    expect(() => run(body)).toThrow(RuneError);
  });
});
