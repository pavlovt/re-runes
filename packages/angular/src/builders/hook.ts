// Runs the transform on what TypeScript reads, which is before Angular's compiler sees it:
// the application builder runs a plugin after its own compiler plugin, which reads every `.ts`
// file through TypeScript's program. So `ts.sys.readFile` of the app's own `typescript` is
// patched. Angular compiles in a worker thread, which loads `typescript` on its own: it is given
// `worker-hook.cjs` to preload, which makes the same patch when `typescript` is first required there. The
// webpack builders read through a system of their own, which `installWebpack` wraps.
//
// A mistake in a file (a RuneError) cannot be thrown from here: TypeScript would take the file
// for missing. In this thread it is kept, the file is read as it was written, and the builder
// reports it. In the worker, where the builder cannot see it, the file is read as a statement
// that TypeScript refuses with the message in it.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { transform } from '../transform';

/** Mistakes by file. Filled while a build reads the files, and emptied as they are read again. */
export const mistakes = new Map<string, string>();

let installed = false;

type Read = (file: string, encoding?: string) => string | undefined;

/** Text that TypeScript refuses, with the message in its error. */
export const refusal = (message: string) => `export {};\nconst reRunesMistake: never = ${JSON.stringify(message)};\n`;

/** `read`, with the transform run on the `.ts` files of the app. `onMistake` says what to read instead of a file with a mistake. */
export function transformed(read: Read, onMistake?: (message: string) => string): Read {
  return function (this: unknown, file, encoding) {
    const text = read.call(this, file, encoding);
    if (text === undefined || !/\.[cm]?ts$/.test(file) || file.endsWith('.d.ts') || /[\\/]node_modules[\\/]/.test(file)) return text;
    try {
      const out = transform(text, file);
      mistakes.delete(file);
      return out ? out.code : text;
    } catch (error) {
      if ((error as Error).name !== 'RuneError') throw error;
      if (onMistake) return onMistake((error as Error).message);
      mistakes.set(file, (error as Error).message);
      return text;
    }
  };
}

export function install(workspaceRoot: string): void {
  if (installed) return;
  installed = true;
  // Angular compiles in a worker thread (Piscina), which makes its own copy of `typescript`. A worker
  // does not take `process.execArgv` or NODE_OPTIONS from this process, so each one that is made
  // from now on is given `--require worker-hook.cjs` (a file next to this one, in `dist/builders`).
  const workers = createRequire(__filename)('node:worker_threads') as { Worker: typeof import('node:worker_threads').Worker };
  const Original = workers.Worker;
  const preload = join(__dirname, 'worker-hook.cjs');
  workers.Worker = class extends Original {
    constructor(file: ConstructorParameters<typeof Original>[0], options: ConstructorParameters<typeof Original>[1] = {}) {
      super(file, { ...options, execArgv: [...(options.execArgv ?? process.execArgv), '--require', preload] });
    }
  };
  const ts = createRequire(workspaceRoot + '/package.json')('typescript') as { sys: { readFile: Read } };
  ts.sys.readFile = transformed(ts.sys.readFile);
}

let webpackInstalled = false;

/**
 * The webpack builders make the host of TypeScript from a system that reads through webpack's file
 * system, not `ts.sys`, and `typescript` does not let its exports be changed. So the function of
 * `@ngtools/webpack` that makes that system is wrapped, to read through the transform.
 */
export function installWebpack(workspaceRoot: string): void {
  if (webpackInstalled) return;
  webpackInstalled = true;
  const fromRoot = createRequire(workspaceRoot + '/package.json');
  const fromBuild = createRequire(fromRoot.resolve('@angular-devkit/build-angular/package.json'));
  const system = fromBuild('@ngtools/webpack/src/ivy/system') as { createWebpackSystem: (...args: unknown[]) => { readFile: Read } };
  const create = system.createWebpackSystem;
  system.createWebpackSystem = (...args) => {
    const result = create(...args);
    result.readFile = transformed(result.readFile);
    return result;
  };
}
