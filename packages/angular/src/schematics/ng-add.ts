// `ng add @re-runes/angular`: the application and dev-server targets use this package's builders.
// Written without `@angular-devkit/schematics`, whose types a rule needs only by shape.

interface Tree {
  exists(path: string): boolean;
  read(path: string): Buffer | null;
  overwrite(path: string, content: string): void;
}

const BUILDERS: Record<string, string> = {
  '@angular/build:application': '@re-runes/angular:application',
  '@angular/build:dev-server': '@re-runes/angular:dev-server',
};

export function ngAdd() {
  return (tree: Tree) => {
    if (!tree.exists('angular.json')) throw new Error('re-runes: angular.json not found: run `ng add @re-runes/angular` in the workspace root.');
    const workspace = JSON.parse(tree.read('angular.json')!.toString('utf8')) as {
      projects?: Record<string, { architect?: Record<string, { builder?: string }> }>;
    };
    let changed = 0;
    for (const project of Object.values(workspace.projects ?? {})) {
      for (const target of Object.values(project.architect ?? {})) {
        const to = target.builder && BUILDERS[target.builder];
        if (to) {
          target.builder = to;
          changed++;
        }
      }
    }
    if (changed === 0) throw new Error('re-runes: no target uses @angular/build:application or @angular/build:dev-server, so there is nothing to change. See the README for other builders.');
    tree.overwrite('angular.json', JSON.stringify(workspace, null, 2) + '\n');
  };
}
