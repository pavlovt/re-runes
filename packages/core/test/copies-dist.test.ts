// The built files, which are the ones that carry a version and a format: an ESM and a
// CommonJS build of the package, loaded in one process, say that there are two copies.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, test } from 'vitest';

const dist = (file: string) => fileURLToPath(new URL(`../dist/${file}`, import.meta.url));
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

beforeAll(() => {
  if (!existsSync(dist('index.js')) || !existsSync(dist('index.cjs'))) {
    throw new Error('packages/core/dist is missing: run npm run build first');
  }
});

/** Loads built files in one new process, as `import` for .js and as `require` for .cjs. */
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

describe('two builds of the package in one process', () => {
  test('are reported, with the version and the format of each', () => {
    const stderr = load(['index.js', 'index.cjs']);
    expect(stderr).toContain('two copies of @re-runes/core');
    expect(stderr).toContain(`${version} (esm)`);
    expect(stderr).toContain(`${version} (cjs)`);
  });

  test('are not reported in production', () => {
    expect(load(['index.js', 'index.cjs'], { NODE_ENV: 'production' })).not.toContain('two copies');
  });
});

describe('one build', () => {
  test('is one copy for all of its entries', () => {
    expect(load(['index.js', 'reactivity.js', 'window.js', 'devtools.js'])).not.toContain('two copies');
    expect(load(['index.cjs', 'reactivity.cjs', 'window.cjs', 'devtools.cjs'])).not.toContain('two copies');
  });
});
