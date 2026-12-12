// Every Vue sample of the docs and READMEs goes through the Vite plugin as the build would, so
// that a mistake in the docs (a rune where it is not allowed, a wrong shape) fails here. They are
// not type-checked: that needs Vue's own types, and the example does it.
import { readdirSync, readFileSync } from 'node:fs';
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

const plugin = reRunes() as unknown as {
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
