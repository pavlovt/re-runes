// The plugin of the warnings in the terminal is part of `@re-runes/vue/vite`, and none of it is in a build.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, type PluginOption } from 'vite';
import { afterAll, expect, expectTypeOf, test, vi } from 'vitest';
import forVite from '../src/vite';

const root = mkdtempSync(join(tmpdir(), 're-runes-terminal-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
writeFileSync(join(root, 'index.html'), '<!doctype html><script type="module" src="/main.ts"></script>');
writeFileSync(join(root, 'main.ts'), "console.log('app');\n");

test('the plugin is the compiler, what reads @re-runes/core/runes before it, the rewrite of a server template, and, for the dev server only, the reload for state and the warnings in the terminal', () => {
  const plugins = forVite();
  expect(plugins).toHaveLength(5);
  expect(plugins[0]).toMatchObject({ name: 're-runes:runes', enforce: 'pre' });
  expect(plugins[1]).toMatchObject({ name: 're-runes:reload', apply: 'serve', enforce: 'pre' });
  expect(plugins[4]).toMatchObject({ name: 're-runes:terminal', apply: 'serve' });
});

// Checked by the type check, against the types of the Vite that is installed.
test('it goes into `plugins`', () => {
  expectTypeOf(forVite()).toMatchTypeOf<PluginOption>();
});

test('a production build has none of it, also when an assistant runs it', { timeout: 30_000 }, async () => {
  vi.stubEnv('AI_AGENT', '1');
  const result = await build({ root, configFile: false, logLevel: 'silent', plugins: [forVite()], build: { write: false, minify: false } });
  const output = (Array.isArray(result) ? result[0]! : result) as { output: { type: string; code?: string }[] };
  const code = output.output.map((file) => file.code ?? '').join('');
  expect(code).toContain('app');
  expect(code).not.toContain('re-runes:warn');
  vi.unstubAllEnvs();
});
