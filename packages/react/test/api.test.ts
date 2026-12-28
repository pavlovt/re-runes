// What the package exports is what docs/api.md lists. A name added or removed here is a change of the
// public API: the page changes with it.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, test } from 'vitest';
import { apiTests, compiledNamesTest, page } from '../../core/test/api';
import reRunes from '../src/eslint';
import { transform } from '../src/transform';

apiTests(ts, 'react');

const sources = fileURLToPath(new URL('./react/sources/', import.meta.url));
compiledNamesTest('react', () =>
  readdirSync(sources)
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => transform(readFileSync(sources + file, 'utf8'), sources + file)?.code ?? ''),
);

test('the ESLint plugin has the listed rules and configs', () => {
  const listed = page().get('@re-runes/react/eslint')!;
  expect(Object.keys(reRunes.rules!).sort()).toEqual(listed.rules.sort());
  expect(Object.keys(reRunes.configs.recommended ? reRunes.configs : {}).sort()).toEqual(listed.configs.sort());
});
