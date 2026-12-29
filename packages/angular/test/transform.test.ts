import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { RuneError } from '@re-runes/transform';
import * as internal from '../src/internal.ts';
import { transform } from '../src/transform.ts';

describe('the Angular target', () => {
  // The builders read only the code: making the map costs a tenth of the transform.
  it('makes the source map only when it is read', () => {
    const out = transform(`import { $state } from '@re-runes/angular';\nexport const s = $state(1);\n`, 'c.ts')!;
    expect(Object.getOwnPropertyDescriptor(out, 'map')!.get).toBeTypeOf('function');
    expect(out.map!.sources).toEqual(['c.ts']);
    expect(out.map).toBe(out.map);
  });

  it('imports every helper from @re-runes/angular/internal and adds no markRaw', () => {
    const out = transform(
      `import { $state, $derived, $effect } from '@re-runes/angular';\nexport class C { n = $state(1); d = $derived(this.n * 2); constructor() { $effect(() => { this.n; }); } }\n`,
      'c.ts',
    )!.code;
    expect(out).toContain("from '@re-runes/angular/internal'");
    expect(out).not.toContain('markRaw');
    expect(out).not.toContain("from 'vue'");
    expect(out).toContain('$$effect(');
  });

  it('marks the body of the file as module code, for the request guard of the server', () => {
    const out = transform(`import { $state } from '@re-runes/angular';\nexport const s = $state({ n: 1 });\nexport const v = await load();\n`, 'c.ts')!.code;
    expect(out).toMatch(/^import \{[^}]*moduleStart as \$\$moduleStart[^}]*\} from '@re-runes\/angular\/internal'; \$\$moduleStart\(\); /);
    expect(out).toContain('moduleEnd as $$moduleEnd');
    expect(out).toContain('$$moduleResume(await $$moduleWait( load()))');
    expect(out).toMatch(/\n;\$\$moduleEnd\(\);\n$/);
    // A file that makes state without a rune is marked too.
    const reactive = transform(`import { ReactiveMap } from '@re-runes/angular/reactivity';\nexport const m = new ReactiveMap();\n`, 'c.ts')!.code;
    expect(reactive).toContain(`import { moduleStart as $$moduleStart, moduleEnd as $$moduleEnd } from '@re-runes/angular/internal'; $$moduleStart(); import { ReactiveMap }`);
  });

  it('keeps a declared type, for the type check that Angular makes of the output', () => {
    const out = transform(`import { $state } from '@re-runes/angular';\nexport class C { log: string[] = $state([]); }\n`, 'c.ts')!.code;
    expect(out).toContain('$$ref<string[]>([])');
    expect(out).toContain('get log(): string[]');
  });

  it('puts override and the visibility on the accessors, for noImplicitOverride and a private field', () => {
    const out = transform(
      `import { $state } from '@re-runes/angular';\nexport class C extends B { override x = $state(0); private y = $state(1); protected z?: number = $state(); }\n`,
      'c.ts',
    )!.code;
    expect(out).toContain('override get x()');
    expect(out).toContain('override set x(v)');
    expect(out).toContain('private get y()');
    expect(out).toContain('protected get z(): number | undefined');
    expect(out).toContain('#z = $$ref<number | undefined>(undefined)');
  });

  it('refuses $inspect.trace(): Angular does not tell what made an effect run', () => {
    expect(() => transform(`import { $effect, $inspect } from '@re-runes/angular';\n$effect(() => { $inspect.trace('a'); });`, 'c.ts')).toThrow(/\$inspect\.trace is not available in Angular/);
  });

  it('turns $effect.tracking() into the runtime helper, and takes no argument', () => {
    const out = transform(`import { $effect } from '@re-runes/angular';\nexport const t = () => $effect.tracking();\n`, 'c.ts')!.code;
    expect(out).toContain('$$tracking()');
    expect(() => transform(`import { $effect } from '@re-runes/angular';\n$effect.tracking(1);`, 'c.ts')).toThrow(/takes nothing/);
  });

  it('is null for a file of another package, and names Angular in a message', () => {
    expect(transform(`import { $state } from '@re-runes/vue';\nlet a = $state(1);`, 'c.ts')).toBeNull();
    expect(() => transform(`import { $state } from '@re-runes/angular';\n$state.nothing(1);`, 'c.ts')).toThrow(/unknown rune/);
  });
});

describe('a constructor parameter property (NG-8)', () => {
  const head = `import { $state, $derived } from '@re-runes/angular';\nclass Svc { start = 5; }\nexport { Svc };\n`;
  /** The compiled file, as TypeScript emits it with either setting of useDefineForClassFields, which Angular projects use, and run. */
  const construct = async (body: string, define: boolean) => {
    const out = transform(head + body, 'c.ts')!.code;
    const js = ts.transpileModule(out, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true, useDefineForClassFields: define } }).outputText;
    const m = { exports: {} as { Cmp: new (svc: unknown) => { count: number; double: number }; Svc: new () => unknown } };
    new Function('module', 'exports', 'require', js)(m, m.exports, () => internal);
    return new m.exports.Cmp(new m.exports.Svc());
  };

  it('refuses to compile a $state field that reads it', () => {
    const body = `export class Cmp { count = $state(this.svc.start); constructor(private svc: Svc) {} }\n`;
    expect(() => transform(head + body, 'c.ts')).toThrow(RuneError);
    expect(() => transform(head + body, 'c.ts')).toThrow(/reads this\.svc before it is set.*inject\(\)/s);
  });

  it('compiles and runs when the constructor sets the field', async () => {
    const body = `export class Cmp { count!: number; double = $derived(this.count * 2); constructor(private svc: Svc) { this.count = $state(this.svc.start); } }\n`;
    for (const define of [false, true]) {
      const c = await construct(body, define);
      expect(c.count).toBe(5);
      expect(c.double).toBe(10);
    }
  });

  it('runs a $derived that reads it, as the value is made when first read', async () => {
    const body = `export class Cmp { double = $derived(this.svc.start * 2); constructor(private svc: Svc) {} }\n`;
    for (const define of [false, true]) expect((await construct(body, define)).double).toBe(10);
  });
});
