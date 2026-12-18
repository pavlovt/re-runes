// The builders take the options of Angular's own, so they use its schemas. Copied from the
// installed @angular/build when this package is built; Angular reads schemas from inside a package.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const root = dirname(require.resolve('@angular/build/package.json'));
mkdirSync(new URL('../dist/builders/', import.meta.url), { recursive: true });
for (const name of ['application', 'dev-server', 'karma', 'unit-test']) {
  copyFileSync(join(root, 'src/builders', name, 'schema.json'), new URL(`../dist/builders/${name}.schema.json`, import.meta.url));
}
