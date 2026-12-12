// Every Angular sample of the docs and READMEs is compiled as the builders would, so that a
// mistake in the docs (a rune where it is not allowed, a wrong shape) fails here. They are not
// type-checked: that needs Angular's own types, and the example does it.
import { readdirSync, readFileSync } from 'node:fs';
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
