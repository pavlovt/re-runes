// Compiles rune files, and the components that read them, as Node.js itself loads them: for `node --test`, a script or a
// server with no bundler. `node --import @re-runes/react/node app.ts` turns it on. TypeScript and JSX are as Node has
// them, so a `.tsx` file also needs a loader such as tsx, after this one.

import { realpathSync, readFileSync, statSync } from 'node:fs';
import * as module from 'node:module';
import { dirname, resolve as join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXTENSIONS, Looks, scanImportsSync, type Files } from './follow.ts';
import { transform } from './transform/index.ts';

const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;

/** A path written as for a bundler, which another loader may find: with no extension, or `.js` for a `.ts` file. */
function written(specifier: string, folder: string): string | null {
  if (!/^\.{1,2}(\/|$)/.test(specifier)) return null;
  const path = join(folder, specifier);
  const ends = ['', ...EXTENSIONS, ...EXTENSIONS.map((extension) => `/index${extension}`)];
  const tries = ends.map((end) => path + end);
  if (/\.[cm]?jsx?$/.test(path)) tries.push(path.replace(/js(x?)$/, 'ts$1'));
  return tries.find(isFile) ?? null;
}

const files: Files = {
  resolve(specifier, folder, importer) {
    try {
      return module.createRequire(importer).resolve(specifier);
    } catch {
      return written(specifier, folder);
    }
  },
  read: (file) => readFileSync(file, 'utf8'),
  // `node --watch` follows what is loaded, and these files are.
  watch() {},
  realpath: realpathSync,
};

/** The code of a file that Node loads, compiled, or null if there is nothing to do. */
function compiled(url: string, format: string | null | undefined, source: string, looks: Looks): string | null {
  if (!url.startsWith('file:')) return null;
  const file = fileURLToPath(url);
  if (!/\.[cm]?[jt]sx?$/.test(file)) return null;
  // With `--preserve-symlinks` a package of the workspace has the path of its link.
  if (/[\\/]node_modules[\\/]/.test(file) && /[\\/]node_modules[\\/]/.test(realpathSync(file))) return null;
  // Runes are imported, and CommonJS has no `import`. Node may take a file for it until it is parsed.
  if (format?.startsWith('commonjs') && !/^\s*import\b/m.test(source)) return null;
  const { shared, constants } = scanImportsSync(files, file, source, looks);
  // Lines are kept, so that errors and breakpoints are right without `--enable-source-maps` too.
  const out = transform(source, file, { marked: shared.size > 0, shared, constants, retainLines: true });
  if (!out) return null;
  if (!out.map) return out.code;
  const map = Buffer.from(JSON.stringify(out.map)).toString('base64');
  return `${out.code}\n//# sourceMappingURL=data:application/json;base64,${map}`;
}

// The package may be loaded twice: as ESM by `--import` and as CommonJS by `--require`.
const ON = Symbol.for('re-runes.node');
const all = globalThis as { [ON]?: boolean };

if (!all[ON]) {
  if (!module.registerHooks) {
    throw new Error('re-runes: @re-runes/react/node needs Node.js 22.15 or later, which has `registerHooks` of node:module.');
  }
  all[ON] = true;
  // Files do not change while a program runs, or it is started again.
  const looks = new Looks();
  module.registerHooks({
    load(url, context, nextLoad) {
      const loaded = nextLoad(url, context);
      if (loaded.source == null) return loaded;
      const source = typeof loaded.source === 'string' ? loaded.source : new TextDecoder().decode(loaded.source);
      const code = compiled(url, loaded.format, source, looks);
      return code === null ? loaded : { ...loaded, source: code };
    },
  });
}
