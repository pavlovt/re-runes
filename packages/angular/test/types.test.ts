import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { transform } from '../src/transform.ts';

// What the type checker says about the code that the compiler writes, since that is what an Angular build checks.
const package_ = path.resolve(__dirname, '..').replace(/\\/g, '/');

function errors(source: string): string[] {
  const file = package_ + '/probe.ts';
  const code = transform(source, file)!.code;
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    types: [],
    strict: true,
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
  host.fileExists = (f) => f === file || fileExists.call(host, f);
  host.readFile = (f) => (f === file ? code : readFile.call(host, f));
  host.getSourceFile = (f, languageVersion, ...rest) =>
    f === file ? ts.createSourceFile(f, code, languageVersion, true) : getSourceFile.call(host, f, languageVersion, ...rest);
  const program = ts.createProgram([file], options, host);
  return ts.getPreEmitDiagnostics(program, program.getSourceFile(file)).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

describe('types of the generated code', () => {
  it('$inspect(...).with takes a callback with typed values', () => {
    expect(
      errors(`
        import { $inspect } from '@re-runes/angular';
        export class A {
          n = 1;
          s = 'a';
          constructor() {
            $inspect(this.n).with((type, v: number) => console.log(type, v));
            $inspect(this.n, this.s).with((type, v: number, w: string) => console.log(type, v, w));
            $inspect(this.n).with((type, ...v: unknown[]) => console.log(type, ...v));
          }
        }
      `),
    ).toEqual([]);
  });

  it('$inspect(...).with takes a callback with fewer parameters than there are values', () => {
    expect(
      errors(`
        import { $inspect } from '@re-runes/angular';
        export class A {
          n = 1;
          s = 'a';
          constructor() {
            $inspect(this.n).with((type) => console.log(type));
            $inspect(this.n).with(() => {});
            $inspect(this.n, this.s).with((type, v: number) => console.log(type, v));
            $inspect(this.n, this.s).with((type, v) => console.log(type, v));
            const log = (type: 'init' | 'update') => console.log(type);
            $inspect(this.n).with(log);
          }
        }
      `),
    ).toEqual([]);
  });

  it('$inspect(...).with refuses a callback of the wrong type', () => {
    expect(
      errors(`
        import { $inspect } from '@re-runes/angular';
        export class A {
          n = 1;
          constructor() {
            $inspect(this.n).with((type, v: string) => console.log(type, v));
          }
        }
      `),
    ).toHaveLength(1);
  });

  it('a $state of a nullable object that is never assigned has no constraint error', () => {
    expect(
      errors(`
        import { $state } from '@re-runes/angular';
        interface Foo { a: number }
        export function f() {
          const x = $state<Foo | null>({ a: 1 });
          return x;
        }
      `),
    ).toEqual([]);
  });
});
