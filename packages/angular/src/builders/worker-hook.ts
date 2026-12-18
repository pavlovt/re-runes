// Preloaded by the worker threads that Angular makes (`node --require`, see `install` in `hook.ts`).
// A worker has a copy of `typescript` of its own, so the same patch of what it reads is made when
// `typescript` is first required there. A worker that never loads it (the ones that minify, or
// inline i18n) pays nothing: the transform is loaded when the first file is read.
import Module from 'node:module';
import { join } from 'node:path';

type Read = (file: string, encoding?: string) => string | undefined;
interface Hook {
  transformed(read: Read, onMistake?: (message: string) => string): Read;
  refusal(message: string): string;
}

const internals = Module as unknown as { _load(this: unknown, request: string, ...rest: unknown[]): unknown };
const load = internals._load;
let patched = false;

internals._load = function (this: unknown, request: string, ...rest: unknown[]) {
  const exports = load.call(this, request, ...rest) as { sys?: { readFile: Read } };
  if (!patched && request === 'typescript' && exports?.sys) {
    patched = true;
    const read = exports.sys.readFile;
    let transformed: Read | undefined;
    exports.sys.readFile = function (this: unknown, file, encoding) {
      if (!/\.[cm]?ts$/.test(file)) return read.call(this, file, encoding);
      if (!transformed) {
        const hook = require(join(__dirname, 'transform-hook.cjs')) as Hook;
        transformed = hook.transformed(read, hook.refusal);
      }
      return transformed.call(this, file, encoding);
    };
  }
  return exports;
};
