/**
 * Builds, with the Vite of the package, an entry that uses a rune file in a folder where no package is installed. With
 * `peers`, its package.json names them as optional peers, as a package for several frameworks does.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function buildApart(build: (config: any) => Promise<any>, plugins: unknown[], root: string, external: (id: string) => boolean, peers: string[] = []) {
  const folder = mkdtempSync(join(tmpdir(), 're-runes-apart-')).replaceAll('\\', '/');
  const resolved: string[] = [];
  try {
    mkdirSync(`${folder}/src`);
    if (peers.length) {
      const each = <T>(value: T) => Object.fromEntries(peers.map((name) => [name, value]));
      const manifest = { name: 'stores', type: 'module', peerDependencies: each('*'), peerDependenciesMeta: each({ optional: true }) };
      writeFileSync(`${folder}/package.json`, JSON.stringify(manifest));
    }
    const entry = `${folder}/src/cart.rune.ts`;
    writeFileSync(
      entry,
      `import { $state } from '@re-runes/core/runes';\nimport { resource } from '@re-runes/core/runes/reactivity';\n` +
        `export const cart = $state({ n: 1 });\nexport const saved = resource(async () => cart.n, { when: () => cart.n > 1 });\n`,
    );
    const watch = {
      name: 'watch',
      enforce: 'pre',
      async resolveId(this: any, source: string, importer: string, options: object) {
        if (!importer) return null;
        const found = await this.resolve(source, importer, { ...options, skipSelf: true });
        if (found && external(source)) resolved.push(source);
        return found && external(source) && !found.id.includes('optional-peer-dep') ? { id: source, external: true } : null;
      },
    };
    const out = await build({
      root,
      configFile: false,
      logLevel: 'error',
      plugins: [watch, ...plugins],
      build: { write: false, minify: false, lib: { entry, formats: ['es'] } },
    });
    return { code: [out].flat()[0].output[0].code as string, resolved };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
