// The plugin for Vite, and so for Nuxt: `plugins: [reRunes(), vue()]`.
import { parse } from 'vue/compiler-sfc';
import { PACKAGE, RuneError, transform, type TransformResult } from './transform.ts';

const SCRIPT = /\.[cm]?[jt]sx?$/;

/**
 * Written out, not as vite's `Plugin`: a project with two copies of Vite's types (a monorepo)
 * would otherwise find the two not comparable.
 */
export interface ReRunesPlugin {
  name: string;
  enforce: 'pre';
  config: () => { optimizeDeps: { include: string[] } };
  transform: (
    this: { error: (error: { message: string; loc: { file: string; line: number; column: number }; frame: string }) => never },
    code: string,
    id: string,
    options?: { ssr?: boolean },
  ) => TransformResult | null;
}

export default function reRunes(): ReRunesPlugin {
  return {
    name: 're-runes:vue',
    // The transform reads source as it was written, before the Vue plugin compiles it.
    enforce: 'pre',
    config: () => ({
      optimizeDeps: { include: ['@re-runes/vue', '@re-runes/vue/internal', '@re-runes/vue/reactivity'] },
    }),
    transform(code, id, options) {
      if (id.startsWith('\0') || id.includes('/node_modules/') || id.includes('\\node_modules\\')) return null;
      if (!code.includes(PACKAGE)) return null;
      const file = id.split('?')[0]!;
      try {
        if (file.endsWith('.vue')) {
          if (id.includes('?')) return null; // a block of a file that is already done
          const { descriptor } = parse(code, { filename: file });
          const block = descriptor.scriptSetup ?? descriptor.script;
          if (!block) return null;
          return transform(code, file, {
            component: descriptor.scriptSetup !== null,
            script: { start: block.loc.start.offset, end: block.loc.end.offset, lang: block.lang ?? 'js' },
            ssr: options?.ssr,
          });
        }
        return SCRIPT.test(file) && !id.includes('?') ? transform(code, file, { ssr: options?.ssr }) : null;
      } catch (error) {
        if (error instanceof RuneError) {
          this.error({ message: error.message, loc: { file, line: error.loc.line, column: error.loc.column }, frame: error.frame });
        }
        throw error;
      }
    },
  };
}
