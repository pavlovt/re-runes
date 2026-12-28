// @vitest-environment node
// What a browser production build does with the built files: the bundler replaces `process.env.NODE_ENV`
// and Angular's `ngDevMode`, and `process` itself does not exist in the browser. So the files are bundled
// with esbuild as an app would be, and the bundle is run where there is no `process`.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { beforeAll, describe, expect, it } from 'vitest';

// Tests run from the package. The environment is node: esbuild does not work in jsdom's.
const dist = join(process.cwd(), 'dist');

beforeAll(() => {
  if (!existsSync(join(dist, 'internal.js')) || !existsSync(join(dist, 'reactivity.js'))) {
    throw new Error('packages/angular/dist is missing: run npm run build');
  }
});

/** The script is bundled with `ngDevMode` and `NODE_ENV` as given, and run with the logs it made returned. */
async function run(script: string, define: Record<string, string>): Promise<string[]> {
  const result = await build({
    stdin: {
      contents: `
        import { effectRoot, inspect } from ${JSON.stringify(join(dist, 'internal.js'))};
        import { resource } from ${JSON.stringify(join(dist, 'reactivity.js'))};
        import { computed, signal } from '@angular/core';
        const done = (async () => { ${script} })();
        done.then(() => console.log('done'), (error) => console.log('failed ' + error));
      `,
      resolveDir: process.cwd(),
      loader: 'js',
    },
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    define,
    logLevel: 'silent',
  });
  const logs: string[] = [];
  const log = (...args: unknown[]) => logs.push(args.map(String).join(' '));
  // A browser has no `process`. The rest are what the signals and the resources use.
  runInNewContext(result.outputFiles[0]!.text, {
    console: { log, warn: log, error: log },
    document: {},
    queueMicrotask,
    setTimeout,
    clearTimeout,
    AbortController,
    AbortSignal,
    URL,
    URLSearchParams,
  });
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5));
  return logs;
}

const inspected = `
  const stop = effectRoot(() => { inspect(() => [1]); });
  await new Promise((r) => setTimeout(r, 10));
  stop();
`;

const production = { 'process.env.NODE_ENV': '"production"', ngDevMode: 'false' };
// Angular's builder defines ngDevMode as false in production and leaves it alone in development.
const development = {};

// Each test bundles with esbuild, the first of which loads it: slow beside the other tests.
describe('a browser production build', { timeout: 30_000 }, () => {
  it('does not log from $inspect, whatever the build has for `process`', async () => {
    expect(await run(inspected, production)).toEqual(['done']);
  });

  it('does not warn about a resource whose fetcher reads state', async () => {
    const script = `
      const n = signal(1);
      const data = resource(async () => n(), { name: 'r' });
      computed(() => data.current)();
      await new Promise((r) => setTimeout(r, 10));
    `;
    expect(await run(script, production)).toEqual(['done']);
  });

  it('knows that it is production from ngDevMode alone, when the bundler leaves NODE_ENV', async () => {
    expect(await run(inspected, { ngDevMode: 'false' })).toEqual(['done']);
  });

  // Vite and webpack replace NODE_ENV and leave `process` and `ngDevMode` alone.
  it('knows that it is production from NODE_ENV alone, when the bundler leaves ngDevMode', async () => {
    expect(await run(inspected, { 'process.env.NODE_ENV': '"production"' })).toEqual(['done']);
  });
});

describe('a browser development build', { timeout: 30_000 }, () => {
  it('logs from $inspect, with nothing defined by the bundler', async () => {
    expect(await run(inspected, development)).toEqual(['init 1', 'done']);
  });

  it('logs from $inspect, with NODE_ENV defined as development', async () => {
    expect(await run(inspected, { 'process.env.NODE_ENV': '"development"' })).toEqual(['init 1', 'done']);
  });

  it('warns about a resource whose fetcher reads state', async () => {
    const script = `
      const n = signal(1);
      const data = resource(async () => n(), { name: 'r' });
      computed(() => data.current)();
      await new Promise((r) => setTimeout(r, 10));
    `;
    const logs = await run(script, development);
    expect(logs.some((line) => line.includes('the fetcher of the resource "r" read state'))).toBe(true);
  });
});
