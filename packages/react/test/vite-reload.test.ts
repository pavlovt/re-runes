// C-22: an edit of a rune file in the dev server had it run again with its initial state, and the page stayed: what the
// app had loaded once was gone, with no message. The page is reloaded instead. With a real dev server.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import reRunes from '../src/vite';

const files: Record<string, string> = {
  'page.js': `
    import './state.rune.ts';
    import './functions.rune.ts';
    import './views.rune.ts';
    import './alone.js';
    import './raw.rune.ts';
    import './raw.rune.ts?raw';
    import './optional.rune.ts';
    import './keeps.rune.ts';
    import.meta.hot.accept();`,
  'state.rune.ts': `
    import { $state } from '@re-runes/PKG';
    import { first } from './first.js';
    export const ui = $state({ rows: [first] });`,
  'first.js': 'export const first = 1;',
  'made.rune.ts': `
    import { createList } from './functions.rune.ts';
    export const list = createList();`,
  'functions.rune.ts': `
    import { $state } from '@re-runes/PKG';
    export function createList() { const rows = $state([]); return { get rows() { return rows; } }; }
    export class Counter { count = $state(0); }
    export const limits = Object.freeze({ max: 3 });`,
  'views.rune.ts': `
    import { $derived } from '@re-runes/PKG';
    import { ui } from './state.rune.ts';
    const total = $derived(ui.rows.length);
    export const views = { get total() { return total; } };`,
  'alone.js': 'export const alone = 1;',
  'raw.rune.ts': `
    import { $state } from '@re-runes/PKG';
    export const raw = $state({ rows: [] });`,
  'optional.rune.ts': `
    import { $state } from '@re-runes/PKG';
    const make = () => { const rows = $state([]); return rows; };
    export const list = make?.();`,
  'keeps.rune.ts': `
    import { $state } from '@re-runes/PKG';
    export const ui = $state({ n: import.meta.hot?.data.n ?? 0 });
    import.meta.hot?.dispose((data) => { data.n = ui.n; });
    import.meta.hot?.accept();`,
};

let root: string;
let server: ViteDevServer;
const sent = vi.fn();
beforeAll(async () => {
  // In the package, so that the files find what they import.
  root = mkdtempSync(join(import.meta.dirname, 'zz-reload-'));
  for (const [name, code] of Object.entries(files)) writeFileSync(join(root, name), code.replaceAll('PKG', 'react'));
  server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [reRunes()],
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, ws: false, watch: null },
  });
  const client = server.environments.client;
  client.hot.send = sent as never;
  for (const name of Object.keys(files)) if (name !== 'made.rune.ts') await client.transformRequest(`/${name}`);
  // The text of a file, as a page with samples shows it, says nothing of the module.
  await client.transformRequest('/raw.rune.ts?raw');
});
afterAll(async () => {
  await server?.close();
  rmSync(root, { recursive: true, force: true });
});

/** What the browser is told when a file is saved. */
async function save(name: string) {
  sent.mockClear();
  const file = join(root, name).replaceAll('\\', '/');
  writeFileSync(file, `${files[name]!.replaceAll('PKG', 'react')}\n// edited`);
  server.watcher.emit('change', file);
  await vi.waitFor(() => expect(sent).toHaveBeenCalled());
  return [...new Set(sent.mock.calls.map(([payload]) => payload.type))];
}

describe('C-22: an edit in the Vite dev server', () => {
  test.each([
    ['a rune file that holds state', 'state.rune.ts'],
    ['a file that one imports', 'first.js'],
    ['one whose text is imported with `?raw` too', 'raw.rune.ts'],
    ['one that makes its state with an optional call', 'optional.rune.ts'],
  ])('of %s reloads the page', async (_, name) => {
    expect(await save(name)).toEqual(['full-reload']);
  });

  test.each([
    ['a rune file with functions and classes only', 'functions.rune.ts'],
    ['one with a `$derived` only', 'views.rune.ts'],
    ['a file that no rune file imports', 'alone.js'],
    ['the component itself', 'page.js'],
    ['a rune file that carries its state over itself, with `import.meta.hot`', 'keeps.rune.ts'],
  ])('of %s is an update, as ever', async (_, name) => {
    expect(await save(name)).toEqual(['update']);
  });

  test('of functions reloads the page once a rune file keeps what they make', async () => {
    await server.environments.client.transformRequest('/made.rune.ts');
    const page = join(root, 'page.js');
    writeFileSync(page, `import './made.rune.ts';${files['page.js']!}`);
    server.environments.client.moduleGraph.onFileChange(page.replaceAll('\\', '/'));
    await server.environments.client.transformRequest('/page.js');
    expect(await save('functions.rune.ts')).toEqual(['full-reload']);
  });
});
