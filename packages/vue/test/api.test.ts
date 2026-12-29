// @vitest-environment node
// What the package exports is what docs/api.md lists. A name added or removed here is a change of the
// public API: the page changes with it.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { apiTests, compiledNamesTest } from '../../core/test/api';
import reRunes from '../src/vite.ts';

apiTests(ts, 'vue');

// Through the plugin, which also takes a whole single-file component.
const plugin = reRunes().find(({ name }) => name === 're-runes:vue') as unknown as {
  transform: (this: typeof context, code: string, id: string, options: { ssr: boolean }) => { code: string } | null;
};
const context = {
  error(error: { message: string }): never {
    throw new Error(error.message);
  },
};
const sources = fileURLToPath(new URL('./sources/', import.meta.url));
compiledNamesTest('vue', () =>
  readdirSync(sources)
    .filter((file) => /\.(vue|rune\.ts)$/.test(file))
    .flatMap((file) => [false, true].map((ssr) => plugin.transform.call(context, readFileSync(sources + file, 'utf8'), sources + file, { ssr })?.code ?? '')),
);
