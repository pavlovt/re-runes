// The builders take the options of Angular's own, so they use its schemas. Copied from the
// installed @angular/build when this package is built; Angular reads schemas from inside a package.
// Pointing builders.json at the app's own @angular/build does not work: Architect refuses a schema path that
// leaves the package, and @angular/build's `exports` hide src/builders, so `require.resolve` cannot reach it.
// The webpack builders' schemas are in `schemas/`, copied from @angular-devkit/build-angular 22.3.2
// (a package that Angular has deprecated, so it is not a dependency).
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const root = dirname(require.resolve('@angular/build/package.json'));
mkdirSync(new URL('../dist/builders/', import.meta.url), { recursive: true });
for (const name of ['application', 'dev-server', 'karma', 'unit-test']) {
  copyFileSync(join(root, 'src/builders', name, 'schema.json'), new URL(`../dist/builders/${name}.schema.json`, import.meta.url));
}
for (const name of readdirSync(new URL('../schemas/', import.meta.url))) {
  copyFileSync(new URL(`../schemas/${name}`, import.meta.url), new URL(`../dist/builders/${name}`, import.meta.url));
}
