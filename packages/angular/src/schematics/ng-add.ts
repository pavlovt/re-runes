// `ng add @re-runes/angular`: the application, dev-server, karma and unit-test targets use this package's builders,
// and so do the webpack builders of `@angular-devkit/build-angular` (browser, dev-server, karma).
// Written without `@angular-devkit/schematics`, whose types a rule needs only by shape.

interface Tree {
  exists(path: string): boolean;
  read(path: string): Buffer | null;
  overwrite(path: string, content: string): void;
}

const BUILDERS: Record<string, string> = {
  '@angular/build:application': '@re-runes/angular:application',
  '@angular/build:dev-server': '@re-runes/angular:dev-server',
  '@angular/build:karma': '@re-runes/angular:karma',
  '@angular/build:unit-test': '@re-runes/angular:unit-test',
  '@angular-devkit/build-angular:application': '@re-runes/angular:application',
  '@angular-devkit/build-angular:browser': '@re-runes/angular:browser',
  '@angular-devkit/build-angular:karma': '@re-runes/angular:webpack-karma',
};
const WEBPACK = '@angular-devkit/build-angular:';
const OURS = '@re-runes/angular:';

export function ngAdd() {
  return (tree: Tree) => {
    if (!tree.exists('angular.json')) throw new Error('re-runes: angular.json not found: run `ng add @re-runes/angular` in the workspace root.');
    const workspace = JSON.parse(tree.read('angular.json')!.toString('utf8').replace(/^\uFEFF/, '')) as {
      projects?: Record<string, { architect?: Record<string, { builder?: string }> }>;
    };
    let changed = 0;
    let done = 0;
    for (const project of Object.values(workspace.projects ?? {})) {
      const targets = Object.values(project.architect ?? {});
      // The dev server of build-angular serves a webpack build (`browser`) or an esbuild one (`application`).
      const webpack = targets.some((target) => target.builder === WEBPACK + 'browser' || target.builder === OURS + 'browser');
      for (const target of targets) {
        const to = target.builder === WEBPACK + 'dev-server' ? (webpack ? '@re-runes/angular:webpack-dev-server' : '@re-runes/angular:dev-server') : target.builder && BUILDERS[target.builder];
        if (to) {
          target.builder = to;
          changed++;
        } else if (target.builder?.startsWith(OURS)) done++;
      }
    }
    if (changed === 0 && done > 0) return;
    if (changed === 0) throw new Error('re-runes: no target uses a builder of @angular/build or @angular-devkit/build-angular (application, browser, dev-server, karma, unit-test), so there is nothing to change. See the README for other builders.');
    tree.overwrite('angular.json', JSON.stringify(workspace, null, 2) + '\n');
  };
}
