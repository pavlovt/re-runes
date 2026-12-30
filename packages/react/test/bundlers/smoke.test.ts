// Each bundler builds a tiny app. The hook in it gets `useModuleRune` only if the
// plugin followed the barrel with that bundler's own resolver.
import { rspack } from '@rspack/core';
import * as esbuild from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { rollup } from 'rollup';
import webpack from 'webpack';
import { expect, test } from 'vitest';
import forEsbuild from '../../src/esbuild';
import forRollup from '../../src/rollup';
import forRspack from '../../src/rspack';
import forWebpack from '../../src/webpack';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const external = ['react', '@re-runes/react', '@re-runes/react/internal', '@re-runes/react/reactivity', 'some-package/re-runes/react'];

async function withEsbuild(entry: string) {
  const result = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'esm',
    external,
    plugins: [forEsbuild()],
  });
  return result.outputFiles[0]!.text;
}

async function withRollup(entry: string) {
  const bundle = await rollup({ input: entry, external, plugins: [forRollup()] });
  const { output } = await bundle.generate({ format: 'es' });
  return output[0].code;
}

/** webpack and Rspack take the same config. */
async function withWebpackLike(entry: string, name: string, compile: (config: any) => any, plugin: unknown) {
  const folder = path(`../../node_modules/.cache/re-runes-smoke/${name}/`);
  const compiler = compile({
    mode: 'none',
    devtool: false,
    entry,
    output: { path: folder, filename: 'main.js' },
    externals: Object.fromEntries(external.map((id) => [id, `var ${JSON.stringify(id)}`])),
    plugins: [plugin],
  });
  await new Promise<void>((done, fail) =>
    compiler.run((error: Error | null, stats: any) => {
      if (error || stats.hasErrors()) fail(error ?? new Error(stats.toString('errors-only')));
      else compiler.close(() => done());
    }),
  );
  return readFile(`${folder}main.js`, 'utf8');
}

const bundlers: [string, (entry: string) => Promise<string>][] = [
  ['esbuild', withEsbuild],
  ['Rollup', withRollup],
  ['webpack', (entry) => withWebpackLike(entry, 'webpack', webpack, forWebpack())],
  ['Rspack', (entry) => withWebpackLike(entry, 'rspack', rspack, forRspack())],
];

test.each(bundlers)('%s takes a file that imports @re-runes/core/runes', { timeout: 60_000 }, async (_, build) => {
  const code = await build(path('./fixture/runes.js'));
  expect(code).toContain('@re-runes/react/reactivity');
  expect(code).toContain('proxy');
  expect(code).not.toMatch(/\$state\(|@re-runes\/core/);
});

test.each(bundlers)("%s takes another package's entry for re-runes as the one of React", { timeout: 60_000 }, async (_, build) => {
  // Nothing but `some-package/re-runes/react` is there: the name without a framework would not resolve.
  const code = await build(path('./fixture/entry.js'));
  expect(code).toContain('some-package/re-runes/react');
  expect(code).toContain('useModuleRune');
});

test.each(bundlers)('%s', { timeout: 60_000 }, async (_, build) => {
  const code = await build(path('./fixture/main.js'));
  expect(code).toContain('useModuleRune');
  expect(code).toContain('proxy');
  expect(code).not.toContain('$state(');
});
