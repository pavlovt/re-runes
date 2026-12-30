import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { RuneError } from '@re-runes/transform';
import { HOSTILE } from '../../transform/test/hostile-inputs.ts';
import { transform } from '../src/transform.ts';

// An Angular build type-checks the file that the compiler wrote, not the one the user wrote. So a file
// that is right as written must still be right after the compiler: no test that only parses the output
// sees a wrong type. One TypeScript program holds every input twice, as written and as compiled, and
// an input with no error as written must have none as compiled.
const package_ = path.resolve(__dirname, '..').replace(/\\/g, '/');
const RUNES = `import { $state, $derived, $effect, $inspect } from '@re-runes/angular';\n`;

/** Inputs for the positions of a type, which the hostile list (about syntax) does not have. */
const TYPED: { name: string; code: string }[] = [
  {
    name: 'typeof a state variable in an annotation, a parameter, a return type and a declare',
    code: `let n = $state(0);
const a: typeof n = 1;
function r(): typeof n { return n; }
export const set = (v: typeof n) => { n = v + a + r(); };
declare const other: typeof n;
export type N = typeof n;
export const sum = () => other + n;`,
  },
  {
    name: 'typeof a member of a state variable',
    code: `let user = $state({ name: 'a', tags: ['x'] });
export function rename(name: typeof user.name, tags: typeof user.tags = []): typeof user { user = { name, tags }; return user; }`,
  },
  {
    name: 'typeof a derived and a raw state',
    code: `let n = $state(1);
const d = $derived(n * 2);
let r = $state.raw({ a: 1 });
export function read(): [typeof d, typeof r.a] { n++; r = { a: d }; const out: [typeof d, typeof r.a] = [d, r.a]; return out; }`,
  },
  {
    name: 'typeof a name that shadows a state variable',
    code: `let n = $state(0);
export function f(n: string): typeof n { const m: typeof n = n + 'a'; return m; }
export const inc = () => { n++; };`,
  },
  {
    name: 'typeof in a generic argument, an array and a union',
    code: `let n = $state(0);
const seen = new Map<string, typeof n>();
const list: Array<typeof n> = [];
let last: typeof n | undefined;
export const add = () => { n++; seen.set('a', n); list.push(n); last = n; return last; };`,
  },
  {
    name: 'typeof a rune field of this in a method',
    code: `export class Counter {
  count = $state(0);
  label = $derived('n' + this.count);
  add(by: typeof this.count): typeof this.label { this.count += by; return this.label; }
}`,
  },
  {
    name: 'a typed state, a union and an optional value',
    code: `interface Todo { text: string; done: boolean }
let todos = $state<Todo[]>([]);
let picked = $state<Todo | null>(null);
let later = $state<number>();
export const pick = (todo: Todo) => { todos = [...todos, todo]; picked = todo; later = (later ?? 0) + 1; return picked.text.length + todos.length; };`,
  },
  {
    name: 'a class with modifiers, a constructor and a private field',
    code: `class Base { id = 1; }
export class Cart extends Base {
  private items = $state<string[]>([]);
  protected readonly size = $derived(this.items.length);
  #open = $state(false);
  constructor(first?: string) { super(); if (first) this.items.push(first); }
  toggle(): boolean { this.#open = !this.#open; return this.#open && this.size > 0; }
}`,
  },
  {
    name: 'an effect with a cleanup, and an inspect',
    code: `export class Clock {
  now = $state(0);
  constructor() {
    $effect(() => { const id = setInterval(() => this.now++, 1000); return () => clearInterval(id); });
    $inspect(this.now).with((type, value: number) => console.log(type, value));
  }
}`,
  },
  {
    name: 'updates, compound and logical assignments',
    code: `let n = $state(0);
let s = $state<string | undefined>(undefined);
export const run = (): number => { n++; --n; n += 2; n **= 2; s ??= 'a'; s &&= s + 'b'; const before: number = n++; return before + s.length; };`,
  },
];

const cases = [...TYPED.map(({ name, code }) => ({ name, code: RUNES + code })), ...HOSTILE.map(({ name, code }) => ({ name: `hostile: ${name}`, code: code.replaceAll('$PKG', '@re-runes/angular') }))].map(
  ({ name, code: source }, index) => {
    let compiled: string | undefined;
    try {
      compiled = transform(source, `${package_}/compiled-${index}.rune.ts`)?.code;
    } catch (error) {
      if (!(error instanceof RuneError)) throw error;
    }
    return { name, source, compiled, written: `${package_}/written-${index}.rune.ts`, file: `${package_}/compiled-${index}.rune.ts` };
  },
);

function diagnostics(): Map<string, string[]> {
  const files = new Map<string, string>();
  for (const one of cases) {
    files.set(one.written, one.source);
    if (one.compiled !== undefined) files.set(one.file, one.compiled);
  }
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    types: [],
    strict: true,
    noImplicitOverride: true,
    experimentalDecorators: true,
    skipLibCheck: true,
    noEmit: true,
    useDefineForClassFields: true,
    pathsBasePath: package_,
    paths: {
      '@re-runes/core': ['../core/src/index.ts'],
      '@re-runes/angular': ['./src/index.ts'],
      '@re-runes/angular/internal': ['./src/internal.ts'],
    },
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile } = host;
  host.fileExists = (f) => files.has(f) || fileExists.call(host, f);
  host.readFile = (f) => files.get(f) ?? readFile.call(host, f);
  host.getSourceFile = (f, languageVersion, ...rest) =>
    files.has(f) ? ts.createSourceFile(f, files.get(f)!, languageVersion, true) : getSourceFile.call(host, f, languageVersion, ...rest);
  const program = ts.createProgram([...files.keys()], options, host);
  const found = new Map<string, string[]>();
  for (const file of files.keys()) {
    found.set(
      file,
      ts.getPreEmitDiagnostics(program, program.getSourceFile(file)).map((d) => `TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`),
    );
  }
  return found;
}

describe('the types of compiled rune files', () => {
  const found = diagnostics();

  it.each(TYPED)('as written, it has no type error: $name', ({ name }) => {
    expect(found.get(cases.find((one) => one.name === name)!.written)).toEqual([]);
  });

  it.each(cases)('$name', ({ written, file, compiled }) => {
    // Refused by the compiler, or wrong as written: there is nothing to keep right.
    if (compiled === undefined || found.get(written)!.length > 0) return;
    expect(found.get(file)).toEqual([]);
  });

  it('checks most of the hostile list, not a handful of it', () => {
    const checked = cases.filter((one) => one.compiled !== undefined && found.get(one.written)!.length === 0);
    expect(checked.length).toBeGreaterThan(cases.length / 2);
  });
});
