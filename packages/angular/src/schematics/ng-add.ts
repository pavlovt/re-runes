// `ng add @re-runes/angular`: the application, dev-server, karma and unit-test targets use this package's builders,
// and so do the webpack builders of `@angular-devkit/build-angular` (browser, dev-server, karma).
// An app with a server gets `provideRunesServer()` in its server config, which turns the request guard on.
// Written without `@angular-devkit/schematics`, whose types a rule needs only by shape.

interface Tree {
  exists(path: string): boolean;
  read(path: string): Buffer | null;
  overwrite(path: string, content: string): void;
}

interface Context {
  logger?: { info(message: string): void; warn(message: string): void };
}

interface Target {
  builder?: string;
  options?: { server?: unknown; main?: unknown };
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
  return (tree: Tree, context?: Context) => {
    if (!tree.exists('angular.json')) throw new Error('re-runes: angular.json not found: run `ng add @re-runes/angular` in the workspace root.');
    const workspace = JSON.parse(tree.read('angular.json')!.toString('utf8').replace(/^\uFEFF/, '')) as {
      projects?: Record<string, { architect?: Record<string, Target> }>;
    };
    let changed = 0;
    let done = 0;
    for (const project of Object.values(workspace.projects ?? {})) {
      const targets = Object.values(project.architect ?? {});
      for (const entry of serverEntries(project.architect ?? {})) guardServer(tree, entry, context);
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
    // Run before: the builders are ours. The server config was looked at above, on every run.
    if (changed === 0 && done > 0) return;
    if (changed === 0) throw new Error('re-runes: no target uses a builder of @angular/build or @angular-devkit/build-angular (application, browser, dev-server, karma, unit-test), so there is nothing to change. See the README for other builders.');
    tree.overwrite('angular.json', JSON.stringify(workspace, null, 2) + '\n');
  };
}

// ---- the request guard of an app with a server ----

const IMPORT = `import { provideRunesServer } from '@re-runes/angular/server';`;
const CALL = /\bprovideServerRendering\s*\(/;

/** The files that start the server: `server` of an application build, `main` of a webpack `server` target. */
function serverEntries(targets: Record<string, Target>): string[] {
  const entries: string[] = [];
  for (const [name, target] of Object.entries(targets)) {
    const entry = target.options?.server ?? (name === 'server' ? target.options?.main : undefined);
    if (typeof entry === 'string' && !entries.includes(entry)) entries.push(entry);
  }
  return entries;
}

const clean = (path: string) => path.replace(/^\.?\//, '');

function resolve(tree: Tree, from: string, specifier: string): string | undefined {
  const parts = from.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  const base = parts.join('/');
  return [base + '.ts', base, base + '/index.ts'].find((path) => /\.[cm]?ts$/.test(path) && tree.exists(path));
}

/**
 * Adds `provideRunesServer()` after `provideServerRendering(...)`, in the file that has it: the server
 * entry, or a file that it imports (the config, in an app of `ng new --ssr`). A file that it does not
 * recognise is left as it is, and the two lines to add are printed.
 */
function guardServer(tree: Tree, entry: string, context: Context | undefined): void {
  const queue = [clean(entry)];
  const seen = new Set<string>();
  let found: { path: string; text: string } | undefined;
  // The entry, what it imports, and what that imports: the config is one or two steps away.
  for (let depth = 0; depth < 3 && queue.length > 0; depth++) {
    for (const path of queue.splice(0)) {
      if (seen.has(path) || seen.size >= 50 || !tree.exists(path)) continue;
      seen.add(path);
      const text = tree.read(path)!.toString('utf8');
      if (text.includes('provideRunesServer')) return;
      if (!found && CALL.test(text)) found = { path, text };
      for (const match of text.matchAll(/from\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
        const next = resolve(tree, path, match[1]!);
        if (next) queue.push(next);
      }
    }
  }
  const end = found && endOfCall(found.text, found.text.search(CALL));
  if (!found || end === undefined) {
    context?.logger?.warn(
      `re-runes: the server config of ${entry} was not recognised, so it was left as it is. Add these two lines to it, ` +
        `so that a write to shared state while a request renders is refused:\n  ${IMPORT}\n  providers: [provideServerRendering(...), provideRunesServer()]`,
    );
    return;
  }
  const { path, text } = found;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  let out = text.slice(0, end) + ', provideRunesServer()' + text.slice(end);
  // After the last import, or first in a file that has none (after a byte order mark).
  let at = out.startsWith('\uFEFF') ? 1 : 0;
  let first = true;
  for (const match of out.matchAll(/^import\b(?:[^;'"]*?from\s*)?['"][^'"]+['"][ \t]*;?[ \t]*$/gm)) {
    at = match.index + match[0].length;
    first = false;
  }
  out = first ? out.slice(0, at) + IMPORT + eol + out.slice(at) : out.slice(0, at) + eol + IMPORT + out.slice(at);
  tree.overwrite(path, out);
  context?.logger?.info(`re-runes: added provideRunesServer() to ${path}: a write to shared state while a request renders is refused.`);
}

/** The index after the `)` that closes the call that starts at `start`, past strings and comments. */
function endOfCall(text: string, start: number): number | undefined {
  let depth = 0;
  for (let i = text.indexOf('(', start); i >= 0 && i < text.length; i++) {
    const c = text[i]!;
    if (c === '"' || c === "'" || c === '`') {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++;
    } else if (c === '/' && text[i + 1] === '/') {
      i = text.indexOf('\n', i);
      if (i < 0) return undefined;
    } else if (c === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2);
      if (i < 0) return undefined;
      i++;
    } else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i + 1;
  }
  return undefined;
}
