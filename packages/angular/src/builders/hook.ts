// Runs the transform on what TypeScript reads, which is before Angular's compiler sees it:
// the application builder runs a plugin after its own compiler plugin, which reads every `.ts`
// file through TypeScript's program. So `ts.sys.readFile` of the app's own `typescript` is
// patched, in this thread (parallel compilation, which is a worker, is turned off).
//
// A mistake in a file (a RuneError) cannot be thrown from here: TypeScript would take the file
// for missing. It is kept, the file is read as it was written, and the builder reports it.
import { createRequire } from 'node:module';
import { transform } from '../transform';

/** Mistakes by file. Filled while a build reads the files, and emptied as they are read again. */
export const mistakes = new Map<string, string>();

let installed = false;

export function install(workspaceRoot: string): void {
  if (installed) return;
  installed = true;
  // Read by `@angular/build` when it is loaded, which has not happened yet.
  process.env['NG_BUILD_PARALLEL_TS'] = '0';
  const ts = createRequire(workspaceRoot + '/package.json')('typescript') as { sys: { readFile(file: string, encoding?: string): string | undefined } };
  const read = ts.sys.readFile;
  ts.sys.readFile = function (this: unknown, file: string, encoding?: string) {
    const text = read.call(this, file, encoding);
    if (text === undefined || !/\.[cm]?ts$/.test(file) || file.endsWith('.d.ts') || /[\\/]node_modules[\\/]/.test(file)) return text;
    try {
      const out = transform(text, file);
      mistakes.delete(file);
      return out ? out.code : text;
    } catch (error) {
      if ((error as Error).name !== 'RuneError') throw error;
      mistakes.set(file, (error as Error).message);
      return text;
    }
  };
}
