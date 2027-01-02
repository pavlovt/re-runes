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

// The modules that a compiled template has its loop from: one compiled for a browser, and one for a server.
const LOOPS: Record<string, string> = { vue: 'renderList', 'vue/server-renderer': 'ssrRenderList', '@vue/server-renderer': 'ssrRenderList' };
const IN_PACKAGE = /[\\/]node_modules[\\/]/;
/** Vue itself, which has a loop but no template. */
const VUE = /[\\/]node_modules[\\/](@vue[\\/]|vue[\\/])/;

/**
 * In a server build, the `v-for` of every template goes through the guard (`listSource` of `guarded.ts`): of one that
 * is compiled here, and of one that a package ships compiled, when the package is in the bundle. It runs after the Vue
 * plugin. The lines stay where they are.
 */
function lists() {
  let root = '';
  return {
    name: 're-runes:vue-lists',
    enforce: 'post' as const,
    configResolved(config: { root: string }) {
      root = config.root;
    },
    // A package does not have to see ours from where it is.
    resolveId(
      this: { resolve: (source: string, importer: string, options: object) => Promise<any> },
      source: string,
      importer: string | undefined,
      options: object,
    ): Promise<any> | null {
      if (source !== GUARDED || !importer || !IN_PACKAGE.test(importer)) return null;
      return this.resolve(source, `${root}/index.html`, { ...options, skipSelf: true });
    },
    transform(code: string, id: string, options?: { ssr?: boolean }) {
      if (!options?.ssr || !/\b(ssrR|r)enderList\b/.test(code) || VUE.test(id)) return null;
      let body;
      try {
        body = babelParse(code, { sourceType: 'module' }).program.body;
      } catch {
        return null;
      }
      let out = code;
      let count = 0;
      for (const node of body.reverse()) {
        if (node.type !== 'ImportDeclaration') continue;
        const loop = LOOPS[node.source.value];
        const names = node.specifiers.flatMap((one) => (one.type === 'ImportSpecifier' ? [one] : []));
        const of = (one: (typeof names)[number]) => (one.imported.type === 'Identifier' ? one.imported.name : one.imported.value);
        const list = names.find((one) => of(one) === loop);
        if (!list || names.length < node.specifiers.length) continue;
        const own = `_rr_list${count++ || ''}`;
        const others = names.filter((one) => one !== list).map((one) => code.slice(one.start!, one.end!));
        const lines = code.slice(node.start!, node.end!).split('\n').length - 1;
        out =
          out.slice(0, node.start!) +
          `import { ${[...others, `${loop} as ${own}`].join(', ')} } from "${node.source.value}";` +
          (count === 1 ? `import { listSource as _rr_source } from "${GUARDED}";` : '') +
          `function ${list.local.name}(source, ...rest) { return ${own}(_rr_source(source), ...rest); }${'\n'.repeat(lines)}` +
          out.slice(node.end!);
      }
      return count ? { code: out, map: null } : null;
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
