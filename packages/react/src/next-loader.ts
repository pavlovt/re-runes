// The webpack loader that Next.js runs, under webpack and Turbopack, on every
// source file of the app. It rewrites runes.

import { EXTENSIONS, scanImports, type Files } from './follow.ts';
import { fileFilter, type PlainOptions } from './options.ts';
import { transform } from './transform/index.ts';

/** The parts of the webpack loader context used here. Turbopack has them too. */
export interface LoaderContext {
  resourcePath: string;
  getOptions?(): PlainOptions;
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

/** The loader context as what following imports needs. */
export function loaderFiles(context: LoaderContext): Files {
  const resolve = context.getResolve({ extensions: EXTENSIONS });
  return {
    resolve: (specifier, folder) =>
      new Promise((done) =>
        // What cannot be resolved is for the bundler to report.
        resolve(folder, specifier, (error, found) => done(error || !found ? null : found)),
      ),
    read: (file) =>
      new Promise((done, fail) =>
        context.fs.readFile(file, (error, data) => (error ? fail(error) : done(String(data)))),
      ),
    watch: (file) => context.addDependency(file),
  };
}

export default function reRunesLoader(this: LoaderContext, source: string, inputMap?: unknown): void {
  const done = this.async();
  const file = this.resourcePath;
  // Turbopack before 15.3 has no way to leave packages out of a rule.
  if (/[\\/]node_modules[\\/]/.test(file)) return done(null, source, inputMap);
  if (!fileFilter(this.getOptions?.())(file)) return done(null, source, inputMap);
  const files = loaderFiles(this);

  const run = async () => {
    const { shared, constants } = await scanImports(files, file, source);
    // Turbopack drops loader source maps in places, so lines are kept too.
    const options = { marked: shared.size > 0, shared, constants, retainLines: true };
    let out;
    try {
      out = transform(source, file, { ...options, inputMap: inputMap as object | null | undefined });
    } catch (error) {
      // A map that cannot be read is not worth a failed build; a real error comes again.
      if (!inputMap) throw error;
      out = transform(source, file, options);
    }
    if (out) done(null, out.code, out.map ?? inputMap);
    else done(null, source, inputMap);
  };
  run().catch((error: Error) => done(error));
}
