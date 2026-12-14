// The built files of the package, where the version and the format are: an ESM and a
// CommonJS build in one process are two copies of the package and of core.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, expect, test } from 'vitest';

const dist = (file: string) => fileURLToPath(new URL(`../dist/${file}`, import.meta.url));
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

beforeAll(() => {
  if (!existsSync(dist('index.js')) || !existsSync(dist('index.cjs'))) {
    throw new Error('packages/react/dist is missing: run npm run build first');
  }
});

function load(files: string[], env: Record<string, string> = {}): string {
  const urls = files.map((file) => pathToFileURL(dist(file)).href);
  const script = `
    import { createRequire } from 'node:module';
    import { fileURLToPath } from 'node:url';
    const require = createRequire(import.meta.url);
    for (const url of ${JSON.stringify(urls)}) {
      if (url.endsWith('.cjs')) require(fileURLToPath(url));
      else await import(url);
    }
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'development', ...env },
  });
  expect(result.status, result.stderr).toBe(0);
  return result.stderr;
}

test('an ESM and a CommonJS build are reported, for this package and for core', () => {
  const stderr = load(['index.js', 'index.cjs']);
  expect(stderr).toContain('two copies of @re-runes/react');
  expect(stderr).toContain(`${version} (esm)`);
  expect(stderr).toContain(`${version} (cjs)`);
  expect(stderr).toContain('two copies of @re-runes/core');
});

test('the entries of one build are one copy', () => {
  expect(load(['index.js', 'internal.js', 'reactivity.js', 'query.js'])).not.toContain('two copies');
});

test('nothing is said in production', () => {
  expect(load(['index.js', 'index.cjs'], { NODE_ENV: 'production' })).not.toContain('two copies');
});
