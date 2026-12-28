import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// What the runes give the type checker. `vue-tsc` reads the script of a component and takes a `let`
// declared with a literal for a constant in the template, so a boolean literal must come back as `boolean`.
const package_ = path.resolve(__dirname, '..').replace(/\\/g, '/');

function errors(code: string): string[] {
  const file = package_ + '/probe.ts';
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    types: [],
    strict: true,
    skipLibCheck: true,
    noEmit: true,
    pathsBasePath: package_,
    paths: { '@re-runes/core': ['../core/src/index.ts'], '@re-runes/vue': ['./src/index.ts'] },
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

describe('types of the runes', () => {
  it('a boolean literal is a boolean, so that a template can assign the other value', () => {
    expect(
      errors(`
        import { $state } from '@re-runes/vue';
        const a = $state(false);
        const b = $state(true);
        const c = $state.raw(false);
        const same: [typeof a, typeof b, typeof c] = [true, false, true];
        void same;
      `),
    ).toEqual([]);
  });

  it('other types are kept as they are', () => {
    expect(
      errors(`
        import { $state } from '@re-runes/vue';
        let n = $state(0);
        let s = $state<'a' | 'b'>('a');
        let o = $state({ on: false });
        let u = $state<string>();
        const x: [typeof n, typeof s, typeof o, typeof u] = [1, 'b', { on: true }, undefined];
        // @ts-expect-error a string is not a number
        const bad: typeof n = 'x';
        void x; void bad;
      `),
    ).toEqual([]);
  });
});

describe('types of createContextStore', () => {
  it('takes no argument when the store needs none, and asks for the one it needs', () => {
    const use = (body: string) => errors(`import { createContextStore } from '@re-runes/vue';\n${body}`);
    expect(use(`const [provide] = createContextStore(() => ({ n: 1 }));\nprovide().n.toFixed();`)).toEqual([]);
    expect(use(`const [provide] = createContextStore((start?: number) => ({ start }));\nprovide();\nprovide(1);`)).toEqual([]);
    expect(use(`const [provide] = createContextStore((n: number) => ({ n }));\nprovide();`)).toEqual([expect.stringMatching(/Expected 1 arguments/)]);
  });
});
