// The plugin for Vite, and so for Nuxt: `plugins: [reRunes(), vue()]`.
import { ownRunes, stateReload, terminalWarnings, type Scripts } from '@re-runes/core/vite';
import { langOf, parseScript } from '@re-runes/transform';
import { babelParse, parse } from 'vue/compiler-sfc';
import { GUARDED, PACKAGE, RuneError, transform, type TransformResult } from './transform.ts';

const SCRIPT = /\.[cm]?[jt]sx?$/;

const RUNE_NAME = /^\$(state|derived|effect|inspect)$/;

/**
 * Whether a script imports a rune by name, or the whole package and names one: a comment or a string
 * that mentions a rune does not count. A script that does not parse is left for Vue to report.
 */
function importsRune(code: string, lang = 'js'): boolean {
  const plugins: ('typescript' | 'jsx' | 'decorators-legacy' | 'decoratorAutoAccessors')[] = ['typescript', 'decorators-legacy', 'decoratorAutoAccessors'];
  if (lang.endsWith('x')) plugins.push('jsx');
  let body;
  try {
    body = babelParse(code, { sourceType: 'module', plugins }).program.body;
  } catch {
    return false;
  }
  return body.some(
    (node) =>
      node.type === 'ImportDeclaration' &&
      node.source.value === PACKAGE &&
      node.specifiers.some((specifier) =>
        specifier.type === 'ImportNamespaceSpecifier'
          ? /\$(state|derived|effect|inspect)\b/.test(code)
          : specifier.type === 'ImportSpecifier' && specifier.imported.type === 'Identifier' && RUNE_NAME.test(specifier.imported.name),
      ),
  );
}

/**
 * Written out, not as vite's `Plugin`: a project with two copies of Vite's types (a monorepo)
 * would otherwise find the two not comparable.
 */
interface ReRunesPlugin {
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

const scripts: Scripts = (code, file) => {
  if (!file.endsWith('.vue')) return [{ ast: parseScript(code, langOf(file), file), at: 0 }];
  const { script, scriptSetup } = parse(code, { filename: file }).descriptor;
  return [script, scriptSetup].flatMap((block) => {
    if (!block) return [];
    try {
      return [{ ast: parseScript(block.content, block.lang ?? 'js', file), at: block.loc.start.offset }];
    } catch {
      return []; // Vue reports it, and the other script is still read.
    }
  });
};

/** Goes into Vite's `plugins`. How many plugins these are, and what each does, may change. */
export default function reRunes(): { name: string }[] {
  return [ownRunes(PACKAGE, 'vue', scripts), stateReload(scripts), compiler(), lists(), terminalWarnings()];
}

// The import of a compiled template, on one line.
const RENDERER = /import\s*\{([^}]*)\}\s*from\s*(["'])(?:vue\/server-renderer|@vue\/server-renderer)\2;?/;
const LIST = /^ssrRenderList(\s+as\s+[\w$]+)?$/;

/**
 * In a server build, the `v-for` of every template that is compiled here goes through the guard
 * (`listSource` of `guarded.ts`). It runs after the Vue plugin. The lines stay where they are.
 */
function lists() {
  return {
    name: 're-runes:vue-lists',
    enforce: 'post' as const,
    transform(code: string, id: string, options?: { ssr?: boolean }) {
      if (!options?.ssr || id.includes('/node_modules/') || id.includes('\\node_modules\\') || !code.includes('ssrRenderList')) return null;
      const found = RENDERER.exec(code);
      if (!found) return null;
      const names = found[1]!.split(',').map((name) => name.trim()).filter(Boolean);
      const list = names.find((name) => LIST.test(name));
      if (!list) return null;
      const local = /([\w$]+)$/.exec(list)![1]!;
      const others = names.filter((name) => name !== list);
      const lines = found[0].split('\n').length - 1;
      const text =
        `import { ${[...others, 'ssrRenderList as _rr_list'].join(', ')} } from "vue/server-renderer";` +
        `import { listSource as _rr_source } from "${GUARDED}";` +
        `const ${local} = (source, item) => _rr_list(_rr_source(source), item);${'\n'.repeat(lines)}`;
      return { code: code.slice(0, found.index) + text + code.slice(found.index + found[0].length), map: null };
    },
  };
}

function compiler(): ReRunesPlugin {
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
          // With both blocks only `<script setup>` is compiled: a rune in the other would run as it is.
          const plain = descriptor.scriptSetup && descriptor.script;
          if (plain && plain.content.includes(PACKAGE) && importsRune(plain.content, plain.lang)) {
            throw new RuneError(
              'runes in the plain <script> of a component that also has <script setup> are not compiled: ' +
                'move them into <script setup>, or into a *.rune.ts file',
              plain.loc.start.offset + plain.content.indexOf(PACKAGE),
              code,
              file,
            );
          }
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
