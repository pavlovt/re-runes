// Size budget: the gzipped size of each package's ES module files in dist (entries and shared chunks).
// A package that grows past its budget fails: raise the budget here on purpose, in the change that grows it.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

// Set in M70, at 0.18.0, with about 5% of room each, so that a fix does not have to raise a budget
// and a raise still means that a package grew on purpose (DESIGN.md, "Decisions from M70").
// Core, Vue and Angular were raised for `pages` and `keyed` (DESIGN.md, "Decisions from M71"), and React for the
// scan of constants and the families held in objects ("Decisions after M71: what the ports of three apps found").
// Core and React again in the work on Phases 11 to 13, by what each change measured.
const budgets = { core: 46500, react: 59500, vue: 12300, angular: 9250, transform: 12500 };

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
  const room = over ? `${bytes - budget} B over` : `${budget - bytes} B left (${(((budget - bytes) / budget) * 100).toFixed(1)}%)`;
  console.log(`${over ? 'OVER ' : 'ok   '} ${name.padEnd(10)} ${String(bytes).padStart(7)} B gzip, budget ${budget} B, ${room}`);
}
if (failed) process.exit(1);
