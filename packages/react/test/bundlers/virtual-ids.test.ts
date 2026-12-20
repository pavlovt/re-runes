// A module that no file holds, such as a virtual one that a plugin resolves with
// no `\0` in front, is a module with no rune imports. It is not a failed build.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { afterAll, expect, test } from 'vitest';
import forVite from '../../src/vite';

const root = mkdtempSync(join(tmpdir(), 're-runes-virtual-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
writeFileSync(join(root, 'main.ts'), "import cfg from 'virtual:cfg.ts';\nexport const value = cfg;\n");

test.each([
  ['no \\0 in front', 'virtual:cfg.ts'],
  ['a \\0 in front', '\0virtual:cfg.ts'],
])('vite build with a virtual .ts module, %s', { timeout: 60_000 }, async (_, id) => {
  const result: any = await build({
    root,
    logLevel: 'silent',
    configFile: false,
    plugins: [
      {
        name: 'virtual-config',
        resolveId: (source) => (source === 'virtual:cfg.ts' ? id : undefined),
        load: (loaded) => (loaded === id ? 'export default "x";' : undefined),
      },
      forVite(),
    ],
    build: {
      write: false,
      lib: { entry: join(root, 'main.ts'), formats: ['es'] },
    },
  });
  const output = Array.isArray(result) ? result[0].output : result.output;
  expect(output[0].code).toContain('"x"');
});
