// The plugin for Vite, Rollup, esbuild, webpack and Rspack. Next.js has its own
// setup in next.ts, because Turbopack takes loaders only.

import { readFile } from 'node:fs/promises';
import { createUnplugin } from 'unplugin';
import { sharedImports, type Files } from './follow.ts';
import { loaderFiles } from './next-loader.ts';
import { transform } from './transform/index.ts';

export const unplugin = createUnplugin(() => {
  // For Vite: which files were transformed by what they found in a watched one.
  const watchedBy = new Map<string, Set<string>>();

  return {
    name: 're-runes',
    // The transform reads source as it was written, and React Compiler must see its output.
    enforce: 'pre',
    transform: {
      filter: {
        // The \0 ids are other plugins' virtual modules.
        id: { include: /\.[cm]?[jt]sx?$/, exclude: [/[\\/]node_modules[\\/]/, /^\0/] },
      },
      async handler(code, id) {
        const found = files(this);
        const shared = await sharedImports(
          {
            ...found,
            watch(file) {
              found.watch(file);
              watchedBy.set(file, (watchedBy.get(file) ?? new Set()).add(id));
            },
          },
          id,
          code,
        );
        return transform(code, id, { marked: shared.size > 0, shared });
      },
    },
    vite: {
      // The transform adds an import of @re-runes/react/internal, which Vite would
      // otherwise find only while serving, and then reload the page.
      config: () => ({ optimizeDeps: { include: ['@re-runes/react', '@re-runes/react/internal', '@re-runes/react/reactivity'] } }),
      // When a barrel changes, Vite keeps what it has for the files that import it,
      // which would keep a component from being rewritten for the state it now gets.
      hotUpdate(this: any, { file }: { file: string }) {
        const graph = this.environment.moduleGraph;
        for (const importer of watchedBy.get(file) ?? []) {
          for (const module of graph.getModulesByFile(importer) ?? []) graph.invalidateModule(module);
        }
      },
    },
  };
});

/** Each bundler resolves and watches in its own way. */
function files(context: any): Files {
  const native = context.getNativeBuildContext?.();
  if (native?.framework === 'webpack' || native?.framework === 'rspack') {
    return loaderFiles(native.loaderContext);
  }
  const shared = {
    read: (file: string) => readFile(file, 'utf8'),
    watch: (file: string) => context.addWatchFile(file),
  };
  if (native?.framework === 'esbuild') {
    return {
      ...shared,
      async resolve(specifier, folder) {
        const found = await native.build.resolve(specifier, {
          resolveDir: folder,
          kind: 'import-statement',
        });
        return found.errors.length || found.external || found.namespace !== 'file' ? null : found.path;
      },
    };
  }
  // Vite and Rollup.
  return {
    ...shared,
    async resolve(specifier, _folder, importer) {
      const found = await context.resolve(specifier, importer);
      if (!found || found.external || found.id.startsWith('\0')) return null;
      return found.id.split('?')[0];
    },
  };
}
