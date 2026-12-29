// Size budget: the gzipped size of each package's ES module files in dist (entries and shared chunks).
// A package that grows past its budget fails: raise the budget here on purpose, in the change that grows it.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

// Vue's has about 400 B of room, so that a small change does not fail for nothing.
const budgets = { core: 36000, react: 49500, vue: 11500, angular: 8300, transform: 12000 };

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return path.endsWith('.js') ? [path] : [];
  });
}

let failed = false;
for (const [name, budget] of Object.entries(budgets)) {
  const bytes = files(`packages/${name}/dist`).reduce((sum, path) => sum + gzipSync(readFileSync(path)).length, 0);
  const over = bytes > budget;
  failed ||= over;
  console.log(`${over ? 'OVER ' : 'ok   '} ${name.padEnd(10)} ${String(bytes).padStart(7)} B gzip, budget ${budget} B`);
}
if (failed) process.exit(1);
