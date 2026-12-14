// What the Vite hookup does when a file that a component was rewritten for changes:
// the components that import it are invalidated, on Vite 5 and on Vite 6 and later.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { unplugin } from '../src/unplugin';

const root = mkdtempSync(join(tmpdir(), 're-runes-hmr-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const barrel = join(root, 'barrel.ts').replaceAll('\\', '/');
const page = join(root, 'Page.tsx').replaceAll('\\', '/');
const other = join(root, 'Other.tsx').replaceAll('\\', '/');
writeFileSync(barrel, "export { cart } from './store.rune';");
writeFileSync(join(root, 'store.rune.ts'), 'export const cart = { n: 0 };');

const component = "import { cart } from './barrel';\nexport function Page() { return <p>{cart.n}</p>; }";
const plain = "export function Page() { return <p>plain</p>; }";

/** A module graph that knows `modules` by file, and records what is invalidated. */
function graph(modules: Record<string, object[]>) {
  return {
    getModulesByFile: vi.fn((file: string) => (file in modules ? new Set(modules[file]) : undefined)),
    invalidateModule: vi.fn(),
  };
}

function setup() {
  const plugin: any = unplugin.vite();
  const context = {
    addWatchFile: vi.fn(),
    // What Vite's resolver gives: an absolute path of the file.
    resolve: async (specifier: string) => ({
      id: specifier === './barrel' ? barrel : `${root.replaceAll('\\', '/')}/${specifier.slice(2)}.ts`,
      external: false,
    }),
  };
  const run = (code: string, id: string) => plugin.transform.handler.call(context, code, id);
  return { plugin, run };
}

describe('a changed barrel', () => {
  let plugin: any;
  let run: (code: string, id: string) => Promise<unknown>;
  beforeEach(async () => {
    ({ plugin, run } = setup());
    await run(component, page);
  });

  test('Vite 6 and later: hotUpdate invalidates the components that import it', () => {
    const module = {};
    const environment = { moduleGraph: graph({ [page]: [module] }) };
    plugin.hotUpdate.call({ environment }, { file: barrel });
    expect(environment.moduleGraph.invalidateModule).toHaveBeenCalledWith(module);
  });

  test('Vite 5: handleHotUpdate invalidates them too', () => {
    const module = {};
    const server = { moduleGraph: graph({ [page]: [module] }) };
    expect(typeof plugin.handleHotUpdate).toBe('function');
    plugin.handleHotUpdate({ file: barrel, server });
    expect(server.moduleGraph.invalidateModule).toHaveBeenCalledWith(module);
  });

  test('a file that was not followed invalidates nothing', () => {
    const server = { moduleGraph: graph({ [page]: [{}] }) };
    plugin.handleHotUpdate({ file: join(root, 'unrelated.ts').replaceAll('\\', '/'), server });
    expect(server.moduleGraph.invalidateModule).not.toHaveBeenCalled();
  });

  test('paths with backslashes and a differently written drive letter are the same file', () => {
    const module = {};
    const server = { moduleGraph: graph({ [page]: [module] }) };
    const written = barrel.replaceAll('/', '\\').replace(/^[A-Za-z]:/, (drive) => drive.toLowerCase());
    plugin.handleHotUpdate({ file: written, server });
    expect(server.moduleGraph.invalidateModule).toHaveBeenCalledWith(module);
  });

  test('a component rewritten so that it no longer follows the barrel is forgotten', async () => {
    await run(plain, page);
    const server = { moduleGraph: graph({ [page]: [{}] }) };
    plugin.handleHotUpdate({ file: barrel, server });
    expect(server.moduleGraph.invalidateModule).not.toHaveBeenCalled();
    expect(server.moduleGraph.getModulesByFile).not.toHaveBeenCalled();
  });

  test('a component that is gone from the module graph is forgotten after one update', async () => {
    await run(component, other);
    const server = { moduleGraph: graph({ [page]: [{}] }) };
    plugin.handleHotUpdate({ file: barrel, server });
    expect(server.moduleGraph.getModulesByFile).toHaveBeenCalledWith(other);
    server.moduleGraph.getModulesByFile.mockClear();
    plugin.handleHotUpdate({ file: barrel, server });
    expect(server.moduleGraph.getModulesByFile).not.toHaveBeenCalledWith(other);
    expect(server.moduleGraph.getModulesByFile).toHaveBeenCalledWith(page);
  });
});
