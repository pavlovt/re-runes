// The webpack loader that Next.js runs, under webpack and Turbopack, on every
// source file of the app. It rewrites runes, and first finds out whether a file
// reaches shared state through plain `.ts` or `.js` files such as a barrel.

import { RUNE_FILE, RUNE_IMPORT, transform } from './transform/index.ts';

/** The parts of the webpack loader context used here. Turbopack has them too. */
export interface LoaderContext {
  resourcePath: string;
  async(): (error: Error | null, code?: string, map?: unknown) => void;
  addDependency(file: string): void;
  getResolve(options: { extensions: string[] }): Resolve;
  fs: { readFile(file: string, callback: (error: Error | null, data?: unknown) => void): void };
}

type Resolve = (
  context: string,
  request: string,
  callback: (error: Error | null, file?: string | false) => void,
) => void;

const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.mts'];

/**
 * The specifier of each static import and re-export, type-only ones aside. A
 * pattern rather than a parser, because it runs on many files; a match inside a
 * comment only means a component gets a scope it did not need.
 */
const SPECIFIER =
  /(?:^|;)[ \t]*(?:import|export)\b(?!\s+type\s+[\w{*])[^'"`;()=]*?['"]([^'"\n]+)['"]/gm;

/** Only plain files in the app are looked into. */
const PLAIN_FILE = /\.[cm]?[jt]s$/;
const PACKAGE_FILE = /[\\/]node_modules[\\/]/;

export default function reRunesLoader(this: LoaderContext, source: string, inputMap?: unknown): void {
  const done = this.async();
  const file = this.resourcePath;
  const resolve = this.getResolve({ extensions: EXTENSIONS });

  const run = async () => {
    const marked = await reachesRune(this, resolve, file, source, new Set([file]));
    // Turbopack drops loader source maps in places, so lines are kept too.
    const out = transform(source, file, { marked, retainLines: true });
    if (out) done(null, out.code, out.map);
    else done(null, source, inputMap);
  };
  run().catch((error: Error) => done(error));
}

/**
 * Whether `code`, found in `file`, imports a rune file, directly or through plain
 * files. Every file looked into becomes a dependency, also when nothing is found,
 * so that adding an import there rebuilds this one. Nothing is remembered between
 * calls: the bundler caches loader results.
 */
async function reachesRune(
  context: LoaderContext,
  resolve: Resolve,
  file: string,
  code: string,
  seen: Set<string>,
): Promise<boolean> {
  const folder = file.replace(/[\\/][^\\/]*$/, '');
  for (const [, specifier] of code.matchAll(SPECIFIER)) {
    if (RUNE_IMPORT.test(specifier!)) return true;
    const target = await new Promise<string | null>((done) =>
      // What cannot be resolved is for the bundler to report.
      resolve(folder, specifier!, (error, found) => done(error || !found ? null : found)),
    );
    if (!target || seen.has(target) || PACKAGE_FILE.test(target)) continue;
    seen.add(target);
    if (RUNE_FILE.test(target)) return true;
    if (!PLAIN_FILE.test(target)) continue;

    context.addDependency(target);
    const content = await new Promise<string>((done, fail) =>
      context.fs.readFile(target, (error, data) => (error ? fail(error) : done(String(data)))),
    );
    if (await reachesRune(context, resolve, target, content, seen)) return true;
  }
  return false;
}
