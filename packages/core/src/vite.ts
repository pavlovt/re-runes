// The browser's `re-runes: ` warnings in the terminal of the Vite dev server, where an AI coding
// assistant reads them. Vite 8 forwards the console itself; this is for Vite 5 to 7, and like Vite 8
// it is on only when an assistant runs the server. It is a part of the Vite plugins of the React and
// Vue packages, not of the public API.

declare const process: { env: Record<string, string | undefined> };

/** The variables that say an assistant runs this process: those of Vite 8's list (std-env) whose presence alone says so. */
export const AGENTS = [
  'AI_AGENT',
  'CLAUDECODE',
  'CLAUDE_CODE',
  'CURSOR_AGENT',
  'GEMINI_CLI',
  'CODEX_SANDBOX',
  'CODEX_THREAD_ID',
  'COPILOT_AGENT',
  'COPILOT_CLI',
  'OPENCODE',
  'AUGMENT_AGENT',
  'REPL_ID',
  'GOOSE_PROVIDER',
  'JUNIE_DATA',
  'JUNIE_SHIM_PATH',
];

const CLIENT = /\/vite\/dist\/client\/client\.mjs$/;

/**
 * Added to the end of Vite's client module, which only the dev server serves. `createHotContext` is
 * the client's own function, and keeps a message until its socket is open.
 */
export const PATCH = `
{
  const hot = createHotContext('/@re-runes/terminal'), warn = console.warn;
  console.warn = (...args) => {
    warn(...args);
    if (typeof args[0] === 'string' && args[0].startsWith('re-runes: ')) hot.send('re-runes:warn', args[0]);
  };
}
`;

/** What the plugin uses of Vite's dev server. */
interface Server {
  config: { server: object; logger: { warn: (message: string, options?: { timestamp?: boolean }) => void } };
  ws: { on: (event: string, listener: (data: unknown) => void) => void };
}

/** Written out, not as vite's `Plugin`, as the other plugins of re-runes are. */
export interface TerminalWarningsPlugin {
  name: string;
  apply: 'serve';
  configureServer: (server: Server) => void;
  transform: (code: string, id: string) => { code: string; map: null } | undefined;
}

export function terminalWarnings(): TerminalWarningsPlugin {
  let on = false;
  return {
    name: 're-runes:terminal',
    apply: 'serve',
    configureServer(server) {
      // Vite 8 has the option: it forwards the console itself, or was told not to.
      on = !('forwardConsole' in server.config.server) && AGENTS.some((name) => process.env[name]);
      if (!on) return;
      server.ws.on('re-runes:warn', (text) => {
        // Anything that reaches the socket can send this. Only a warning of re-runes is printed, on one
        // line, so that it cannot pass for a line of another tool; without control characters, and cut.
        // Not `String(data)`: that throws for some objects, which would stop the server.
        if (typeof text !== 'string' || !text.startsWith('re-runes: ')) return;
        const safe = text
          .replace(/[\r\n\u2028\u2029]+/g, ' ')
          .replace(/[^\x20-\x7e\xa0-\uffff]/g, '')
          .slice(0, 2000);
        server.config.logger.warn(`[browser] ${safe}`, { timestamp: true });
      });
    },
    transform(code, id) {
      if (!on || !CLIENT.test(id.split('?')[0]!.replaceAll('\\', '/'))) return;
      // A client that is not the one known here is left alone.
      if (code.includes('function createHotContext')) return { code: code + PATCH, map: null };
      return;
    },
  };
}

const RUNES = '@re-runes/core/runes';

// The entry that another package has for re-runes, as `getby.js/re-runes`: a scope or none, a name, and
// nothing after it. A name starts with a letter, a digit, `_` or `-`, so a relative path is none.
const ENTRY = String.raw`(?:@[\w-][\w.-]*\/)?[\w-][\w.-]*\/re-runes`;
const IS_ENTRY = new RegExp(`^${ENTRY}$`);
/** One in quotes, wherever it is: whether a file is worth parsing for it. */
const HAS_ENTRY = new RegExp(`(['"])${ENTRY}\\1`);

/** `specifier` as the compiler of `own` reads it: `some-package/re-runes` is `some-package/re-runes/react` for `@re-runes/react`. */
export function ownEntry(specifier: string, own: string): string {
  return IS_ENTRY.test(specifier) ? specifier + own.slice(own.lastIndexOf('/')) : specifier;
}

/** The scripts of a file, as Babel gives them, and where each begins: a `.vue` file can have two. */
export type Scripts = (code: string, file: string) => { ast: unknown; at: number }[];

interface Node {
  type: string;
  [key: string]: any;
}

/** What names a module in `node`: an import, an export from, `import()`, a type, `require` and `vi.mock`. */
function sourceOf(node: Node): Node | undefined {
  if (node.type === 'CallExpression') {
    const { callee } = node as unknown as { callee: Node };
    const mocks = callee.type === 'MemberExpression' && ['vi', 'jest', 'require'].includes(callee.object.name);
    return callee.type === 'Import' || callee.name === 'require' || mocks ? node.arguments[0] : undefined;
  }
  if (node.type === 'TSImportType') return node.argument?.literal ?? node.argument ?? node.source;
  if (node.type === 'TSExternalModuleReference') return node.expression;
  return /^(Import|Export)\w*(Declaration|Expression)$/.test(node.type) ? node.source : undefined;
}

function visit(value: unknown, found: (source: Node) => void): void {
  if (Array.isArray(value)) for (const item of value) visit(item, found);
  else if (value && typeof (value as Node).type === 'string') {
    const source = sourceOf(value as Node);
    if (source?.type === 'StringLiteral') found(source);
    for (const [key, child] of Object.entries(value)) {
      if (child && typeof child === 'object' && key !== 'loc' && !key.endsWith('Comments')) visit(child, found);
    }
  }
}

/**
 * A rune file for every framework imports from `@re-runes/core/runes`. Here such an import becomes
 * one of `own`, the package of this app, before anything else reads the file, and one of another
 * package's entry for re-runes becomes the one for this framework (`ownEntry`). Only the specifier
 * changes, so every line stays where it is. Only a file that has such a name is parsed for it. One
 * that does not parse is an error here: with the name left in, no compiler would look at it.
 */
export function ownImports(code: string, own: string, file: string, scripts: Scripts): string {
  if (!code.includes(RUNES) && !HAS_ENTRY.test(code)) return code;
  /** Where a name begins, with the name and what it becomes. */
  const places = new Map<number, [name: string, becomes: string]>();
  try {
    for (const { ast, at } of scripts(code, file)) {
      visit((ast as { program: unknown }).program, ({ value, start }) => {
        // After the quote. A name written with an escape is not the text that is there, and stays.
        const from = at + start + 1;
        if (!code.startsWith(value, from)) return;
        if (value === RUNES || value.startsWith(`${RUNES}/`)) places.set(from, [RUNES, own]);
        else if (IS_ENTRY.test(value)) places.set(from, [value, ownEntry(value, own)]);
      });
    }
  } catch (error) {
    if (/\.[cm]?[jt]sx?$/.test(file)) throw error;
    return code;
  }
  let out = '';
  let done = 0;
  for (const [from, [name, becomes]] of [...places].sort(([a], [b]) => a - b)) {
    out += code.slice(done, from) + becomes;
    done = from + name.length;
  }
  return out + code.slice(done);
}

interface Resolver {
  resolve(source: string, importer: string, options: object): Promise<{ id: string } | null>;
}

/**
 * The Vite plugin that does it, before the compiler. Such a file may be in a package of a workspace
 * where the app's framework is not installed (pnpm), so what the file does not find is looked up
 * from the app: the package `own`, and `framework`, which compiled code imports. That is for every
 * file of the project and not only for one with such an import: a rune file that only makes an
 * object of a class from another file is compiled as well, and gets an import of `own`.
 */
export function ownRunes(own: string, framework: string, scripts: Scripts) {
  const PACKAGE = /[\\/]node_modules[\\/]/;
  let root = '';
  const found = (source: string) => [own, framework].some((name) => source === name || source.startsWith(`${name}/`));
  return {
    name: 're-runes:runes',
    enforce: 'pre' as const,
    configResolved(config: { root: string }) {
      root = config.root;
    },
    transform(code: string, id: string) {
      if (PACKAGE.test(id)) return null;
      const out = ownImports(code, own, id.split('?')[0]!, scripts);
      return out === code ? null : { code: out, map: null };
    },
    async resolveId(this: Resolver, source: string, importer: string | undefined, options: object): Promise<any> {
      if (!importer || !found(source) || PACKAGE.test(importer)) return null;
      const skip = { ...options, skipSelf: true };
      const beside = await this.resolve(source, importer, skip);
      // For an optional peer that is not installed Vite gives a module that throws, not nothing.
      if (beside && !beside.id.includes('__vite-optional-peer-dep')) return beside;
      return (await this.resolve(source, `${root}/index.html`, skip)) ?? beside;
    },
  };
}

const RUNE_FILE = /\.rune\.[cm]?[jt]sx?$/;
/** Calls that hold nothing an app could lose, or that only wrap a component. */
const HOLDS_NOTHING = /^(\$derived|\$inspect|memo|forwardRef|lazy|Object|Symbol|Math|JSON|Number|String|Boolean|BigInt|RegExp|Date|URL)$/;
/** What runs later, or not at all. */
const LATER = /^(Import|TS(?!As|Satisfies|NonNull|Instantiation|TypeAssertion))|Function|^ObjectMethod$|^Class(Private)?Method$|^ObjectTypeProperty$/;

/** Whether a part of a module calls something as the module runs, so that what it keeps is made anew when it runs again. */
function makes(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(makes);
  if (!value || typeof (value as Node).type !== 'string') return false;
  const node = value as Node;
  if (LATER.test(node.type)) return false;
  // A field of an instance, which nobody has made yet.
  if (/^Class(Private|Accessor)?Property$/.test(node.type) && !node.static) return false;
  if (/^(Optional)?CallExpression$|^NewExpression$/.test(node.type)) {
    let callee = node.callee as Node;
    while (/^(Optional)?MemberExpression$/.test(callee.type)) callee = callee.object;
    if (!HOLDS_NOTHING.test(callee.name)) return true;
    if (callee.name === '$derived' || callee.name === '$inspect') return false;
  }
  return Object.entries(node).some(([key, child]) => child && typeof child === 'object' && key !== 'loc' && !key.endsWith('Comments') && makes(child));
}

interface GraphModule {
  file: string | null;
  isSelfAccepting?: boolean;
  importers: Set<GraphModule>;
  acceptedHmrDeps: Set<GraphModule>;
}

/**
 * The Vite plugin that reloads the page where an update would only empty it. A rune file that runs again has its
 * initial state, and the components that show it stay as they are: what the app loaded once is gone with nothing to
 * say so. So an edit that has a rune file with state run again, its own or one of a file that it imports, is a reload.
 */
export function stateReload(scripts: Scripts) {
  const key = (file: string) => file.replaceAll('\\', '/').replace(/^[A-Za-z]:/, (drive) => drive.toLowerCase());
  /** The rune files that hold state, as they were last served. */
  const holding = new Set<string>();

  const runsAgain = (modules: Iterable<GraphModule>): boolean => {
    const seen = new Set(modules);
    for (const module of seen) {
      if (module.file && holding.has(key(module.file))) return true;
      if (module.isSelfAccepting) continue;
      for (const importer of module.importers) if (!importer.acceptedHmrDeps.has(module)) seen.add(importer);
    }
    return false;
  };

  return {
    name: 're-runes:reload',
    apply: 'serve' as const,
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      const [file, query] = id.split('?') as [string, string?];
      // With `?raw` or `?url` it is another module, which has the text of the file or where it is.
      if (!RUNE_FILE.test(file) || (query && /(^|&)(raw|url|worker|sharedworker)\b/.test(query))) return null;
      // One that says itself what becomes of its state as it runs again.
      if (code.includes('import.meta.hot')) {
        holding.delete(key(file));
        return null;
      }
      try {
        const body = scripts(code, file).map(({ ast }) => (ast as { program: Node }).program.body);
        if (makes(body)) holding.add(key(file));
        else holding.delete(key(file));
      } catch {
        // Whoever compiles it says so. What was served before still counts.
      }
      return null;
    },
    // Vite 6 and later, for each environment: on a server the module simply runs again.
    hotUpdate(this: any, { modules }: { modules: GraphModule[] }): [] | undefined {
      if (this.environment.name !== 'client' || !runsAgain(modules)) return;
      this.environment.hot.send({ type: 'full-reload' });
      return [];
    },
    // Vite 5.
    handleHotUpdate({ modules, server }: { modules: GraphModule[]; server: any }): [] | undefined {
      if (!runsAgain(modules)) return;
      server.ws.send({ type: 'full-reload' });
      return [];
    },
  };
}
