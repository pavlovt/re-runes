// The plugin for Vite, Rollup, esbuild, webpack and Rspack. Next.js has its own
// setup in next.ts, because Turbopack takes loaders only.

import { readFile } from 'node:fs/promises';
import { createUnplugin } from 'unplugin';
import { fileKey as key, Looks, scanImports, type Files } from './follow.ts';
import { loaderFiles } from './next-loader.ts';
import { fileFilter, plainOptions, type Options } from './options.ts';
import { transform } from './transform/index.ts';

export const unplugin = createUnplugin((options?: Options) => {
  const compiles = fileFilter(plainOptions(options));
  // For Vite: which files were transformed by what they found in a watched one.
  // The importers keep the way Vite wrote them, which is how its module graph finds them.
  const watchedBy = new Map<string, Map<string, string>>();
  const watching = new Map<string, Set<string>>();

  // One for each environment of Vite, as they may resolve differently. Vite 5 has none and does not say which it is for.
  let looks = new Map<unknown, Looks>();
  let inVite = false;
  const looksOf = (context: { environment?: unknown; getNativeBuildContext?(): { framework?: string } | null }) => {
    const { environment } = context;
    if (inVite && !environment) return undefined;
    // There, what a file looked for is watched for that file alone, by the resolver, whose file system keeps what it read.
    if (/^(webpack|rspack)$/.test(context.getNativeBuildContext?.()?.framework ?? '')) return undefined;
    if (!looks.has(environment)) looks.set(environment, new Looks());
    return looks.get(environment);
  };

  /** `id` follows nothing yet: what it watched is rebuilt as it is transformed again. */
  const forget = (id: string) => {
    for (const file of watching.get(key(id)) ?? []) {
      const importers = watchedBy.get(file);
      importers?.delete(key(id));
      if (importers?.size === 0) watchedBy.delete(file);
    }
    watching.delete(key(id));
  };

  /** Drops the modules that import `file` and were rewritten for what it passes on. */
  const invalidateImporters = (graph: any, file: string) => {
    const importers = watchedBy.get(key(file));
    for (const importer of importers?.values() ?? []) {
      const modules = graph.getModulesByFile(importer);
      if (!modules?.size) {
        // Gone from the graph: nothing left to invalidate, or to remember.
        forget(importer);
        continue;
      }
      for (const module of modules) graph.invalidateModule(module);
    }
  };

  return {
    name: 're-runes',
    // The transform reads source as it was written, and React Compiler must see its output.
    enforce: 'pre',
    buildStart() {
      looks = new Map();
    },
    watchChange(id, { event }) {
      for (const one of looks.values()) one.changed(id, event);
    },
    transform: {
      filter: {
        // The \0 ids are other plugins' virtual modules.
        id: { include: /\.[cm]?[jt]sx?$/, exclude: [/[\\/]node_modules[\\/]/, /^\0/] },
      },
      async handler(code, id) {
        forget(id);
        if (!compiles(id)) return null;
        const found = files(this);
        const { shared, constants } = await scanImports(
          {
            ...found,
            watch(file) {
              found.watch(file);
              watchedBy.set(key(file), (watchedBy.get(key(file)) ?? new Map()).set(key(id), id));
              watching.set(key(id), (watching.get(key(id)) ?? new Set()).add(key(file)));
            },
          },
          id,
          code,
          looksOf(this as { environment?: unknown }),
        );
        return transform(code, id, { marked: shared.size > 0, shared, constants });
      },
    },
    vite: {
      // The transform adds an import of @re-runes/react/internal, which Vite would
      // otherwise find only while serving, and then reload the page.
      config() {
        inVite = true;
        return { optimizeDeps: { include: ['@re-runes/react', '@re-runes/react/internal', '@re-runes/react/reactivity'] } };
      },
      // When a barrel changes, Vite keeps what it has for the files that import it,
      // which would keep a component from being rewritten for the state it now gets.
      // Vite 6 and later call `hotUpdate`, once for each environment.
      hotUpdate(this: any, { file }: { file: string }) {
        invalidateImporters(this.environment.moduleGraph, file);
      },
      // Vite 5 calls `handleHotUpdate`, which later versions still do for plugins without `hotUpdate`.
      handleHotUpdate({ file, server }: { file: string; server: any }) {
        invalidateImporters(server.moduleGraph, file);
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
