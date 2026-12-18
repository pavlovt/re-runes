// Every Angular sample of the docs and READMEs is compiled as the builders would, so that a
// mistake in the docs (a rune where it is not allowed, a wrong shape) fails here. The compiled
// samples of each page are then type-checked together (templates are not checked: that needs
// the Angular compiler, and the example does it).
import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { transform } from '../src/transform';

const ROOT = process.cwd().replaceAll('\\', '/') + '/../../';
const pages = [
  'README.md',
  'packages/angular/README.md',
  ...readdirSync(ROOT + 'docs')
    .filter((name) => name.startsWith('angular-') && name.endsWith('.md'))
    .map((name) => `docs/${name}`),
];

function samples(page: string) {
  const text = readFileSync(ROOT + page, 'utf8').replaceAll('\r\n', '\n');
  return [...text.matchAll(/^```([\w-]*)[ \t]*(.*)\n([\s\S]*?)^```[ \t]*$/gm)]
    .map(([, language, info, code]) => ({
      file: '/src/' + (/\bfile=(\S+)/.exec(info!)?.[1] ?? 'sample.ts'),
      code: code!,
      language: language!,
    }))
    .filter(({ language, code }) => language === 'ts' && code.includes("'@re-runes/angular'"));
}

describe.each(pages.filter((page) => samples(page).length > 0))('%s', (page) => {
  it.each(samples(page).map((sample) => [sample.file, sample.code] as const))('%s compiles', (file, code) => {
    expect(() => transform(code, file)).not.toThrow();
  });
});

it('finds the samples of the Angular pages', () => {
  expect(pages.flatMap(samples).length).toBeGreaterThan(8);
});

// The compiled samples of a page, as files of one program. They sit in a folder of this package,
// so that `@angular/core` and the rest are found as for any file here.
describe.each(pages.filter((page) => samples(page).length > 0))('%s type-checks', (page) => {
  it('has no type error', () => {
    const package_ = process.cwd().replaceAll('\\', '/') + '/';
    const dir = package_ + 'test/.docs/' + page.replace(/\W/g, '_') + '/';
    const files = new Map<string, string>();
    let anonymous = 0;
    for (const sample of samples(page)) {
      const name = sample.file === '/src/sample.ts' ? `/src/sample${++anonymous}.ts` : sample.file;
      files.set(dir + name.slice(1), transform(sample.code, name)?.code ?? sample.code);
    }
    // `@angular/forms` is not installed in this repository; the form samples were run in an `ng new` app.
    files.set(
      dir + 'forms.d.ts',
      `declare module '@angular/forms' {
  export class FormsModule {}
  export class ReactiveFormsModule {}
  export class FormControl<T> {
    constructor(value: T, options?: { nonNullable?: boolean });
    valueChanges: import('rxjs').Observable<T>;
  }
}`,
    );
    const options: ts.CompilerOptions = {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
      types: [],
      strict: true,
      skipLibCheck: true,
      noEmit: true,
      experimentalDecorators: true,
      pathsBasePath: package_,
      paths: {
        '@re-runes/core': ['../core/src/index.ts'],
        '@re-runes/angular': ['./src/index.ts'],
        '@re-runes/core/devtools': ['../core/src/devtools.ts'],
        '@re-runes/angular/devtools': ['./src/devtools.ts'],
        '@re-runes/angular/internal': ['./src/internal.ts'],
        '@re-runes/angular/reactivity': ['./src/reactivity.ts'],
        '@re-runes/angular/reactivity/window': ['./src/window.ts'],
      },
    };
    const host = ts.createCompilerHost(options);
    const { fileExists, readFile, getSourceFile } = host;
    host.fileExists = (file) => files.has(file) || fileExists.call(host, file);
    host.readFile = (file) => files.get(file) ?? readFile.call(host, file);
    host.getSourceFile = (file, languageVersion, ...rest) => {
      const text = files.get(file);
      return text === undefined ? getSourceFile.call(host, file, languageVersion, ...rest) : ts.createSourceFile(file, text, languageVersion, true);
    };
    const program = ts.createProgram([...files.keys()], options, host);
    const errors = [...files.keys()]
      .flatMap((file) => ts.getPreEmitDiagnostics(program, program.getSourceFile(file)))
      .map((d) => `${d.file?.fileName.replace(dir, '')}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`);
    expect(errors).toEqual([]);
  });
});
