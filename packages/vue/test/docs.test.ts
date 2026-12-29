// Every Vue sample of the docs and READMEs goes through the Vite plugin as the build would, so
// that a mistake in the docs (a rune where it is not allowed, a wrong shape) fails here. The
// compiled `.ts` samples of each page are then type-checked together; `.vue` files are not,
// which needs `vue-tsc`, and the example does it.
import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import reRunes from '../src/vite';

const ROOT = process.cwd().replaceAll('\\', '/') + '/../../';
const pages = [
  'README.md',
  'packages/vue/README.md',
  ...readdirSync(ROOT + 'docs')
    .filter((name) => name.startsWith('vue-') && name.endsWith('.md'))
    .map((name) => `docs/${name}`),
];

const plugin = reRunes().find(({ name }) => name === 're-runes:vue') as unknown as {
  transform(this: { error(error: { message: string }): never }, code: string, id: string): unknown;
};
const context = {
  error(error: { message: string }): never {
    throw new Error(error.message);
  },
};

function samples(page: string) {
  const text = readFileSync(ROOT + page, 'utf8').replaceAll('\r\n', '\n');
  return [...text.matchAll(/^```([\w-]*)[ \t]*(.*)\n([\s\S]*?)^```[ \t]*$/gm)]
    .map(([, language, info, code]) => ({
      file: '/src/' + (/\bfile=(\S+)/.exec(info!)?.[1] ?? (language === 'vue' ? 'sample.vue' : 'sample.ts')),
      code: code!,
      language: language!,
    }))
    .filter(({ language, code }) => ['vue', 'ts'].includes(language) && code.includes("'@re-runes/vue'"));
}

describe.each(pages.filter((page) => samples(page).length > 0))('%s', (page) => {
  it.each(samples(page).map((sample) => [sample.file, sample.code] as const))('%s compiles', (file, code) => {
    expect(() => plugin.transform.call(context, code, file)).not.toThrow();
  });
});

it('finds the samples of the Vue pages', () => {
  expect(pages.flatMap(samples).length).toBeGreaterThan(8);
});

describe.each(pages.filter((page) => samples(page).some((sample) => sample.language === 'ts')))('%s type-checks', (page) => {
  it('has no type error', () => {
    const package_ = process.cwd().replaceAll('\\', '/') + '/';
    const dir = package_ + 'test/.docs/' + page.replace(/\W/g, '_') + '/';
    const files = new Map<string, string>();
    let anonymous = 0;
    // Nuxt's globals (`defineNuxtConfig`, `defineNuxtPlugin`) come from a generated file of a Nuxt project.
    for (const sample of samples(page).filter((sample) => sample.language === 'ts' && !/^\/src\/(nuxt\.config|app\/plugins)/.test(sample.file))) {
      const name = sample.file === '/src/sample.ts' ? `/src/sample${++anonymous}.ts` : sample.file;
      const out = plugin.transform.call(context, sample.code, name) as { code: string } | null;
      files.set(dir + name.slice(1), out?.code ?? sample.code);
    }
    // A component is a `.vue` file, which is not checked here: take it as `any`.
    files.set(dir + 'shims.d.ts', "declare module '*.vue' { const component: any; export default component; }");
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
      paths: {
        '@re-runes/core': ['../core/src/index.ts'],
        '@re-runes/vue': ['./src/index.ts'],
        '@re-runes/core/devtools': ['../core/src/devtools.ts'],
        '@re-runes/vue/devtools': ['./src/devtools.ts'],
        '@re-runes/vue/internal': ['./src/internal.ts'],
        '@re-runes/vue/reactivity': ['./src/reactivity.ts'],
        '@re-runes/vue/reactivity/window': ['./src/window.ts'],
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
