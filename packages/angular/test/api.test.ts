// What the package exports is what docs/api.md lists. A name added or removed here is a change of the
// public API: the page changes with it.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { apiTests, compiledNamesTest } from '../../core/test/api';
import { transform } from '../src/transform.ts';

apiTests(ts, 'angular');

const sources = fileURLToPath(new URL('./sources/', import.meta.url));
compiledNamesTest('angular', () =>
  readdirSync(sources)
    .filter((file) => file.endsWith('.ts'))
    .map((file) => transform(readFileSync(sources + file, 'utf8'), sources + file)?.code ?? ''),
);
