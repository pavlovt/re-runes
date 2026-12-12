// Runs the transform on what TypeScript reads. Patching `ts.sys.readFile` of the one
// typescript that Angular uses, in this thread: parallel compilation (a worker) is off.
// A mistake in a file (a RuneError) cannot be thrown from here: TypeScript would take the file
// for missing. It is kept, the file is read as it was written, and the builder reports it.
const { createRequire } = require('node:module');
const errors = new Map();
let installed = false;
module.exports = { errors, install(root, transform) {
  if (installed) return;
  installed = true;
  process.env.NG_BUILD_PARALLEL_TS = '0';
  const ts = createRequire(root + '/package.json')('typescript');
  const read = ts.sys.readFile;
  ts.sys.readFile = function (file, encoding) {
    const text = read.call(this, file, encoding);
    if (text === undefined || !/\.[cm]?ts$/.test(file) || file.endsWith('.d.ts') || file.includes('node_modules')) return text;
    try {
      const out = transform(text, file);
      errors.delete(file);
      return out ?? text;
    } catch (error) {
      if (error?.name !== 'RuneError') throw error;
      errors.set(file, error.message);
      return text;
    }
  };
} };
