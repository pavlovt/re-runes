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
/** A comment, a template literal or a string: an import in one of the first two is only text. */
const TOKEN = /\/\/.*|\/\*[\s\S]*?\*\/|`(?:[^\\`]|\\[\s\S])*`|(['"])(?:(?!\1)[^\\\n]|\\.)*\1/g;

/**
 * A rune file for every framework imports from `@re-runes/core/runes`. Here such an import becomes
 * one of `own`, the package of this app, before anything else reads the file. Only the specifier
 * changes, so every line stays where it is.
 */
export function ownImports(code: string, own: string): string {
  if (!code.includes(RUNES)) return code;
  return code.replace(TOKEN, (text: string, quote: string | undefined, at: number) => {
    const rest = quote && text.startsWith(RUNES, 1) ? text.slice(1 + RUNES.length) : '';
    if (rest !== quote && !rest.startsWith('/')) return text;
    return /\b(?:from|import)\s*\(?\s*$/.test(code.slice(Math.max(0, at - 80), at)) ? quote + own + rest : text;
  });
}

interface Resolver {
  resolve(source: string, importer: string, options: object): Promise<object | null>;
}

/**
 * The Vite plugin that does it, before the compiler. Such a file may be in a package of a workspace
 * where the app's framework is not installed (pnpm), so what the file does not find is looked up
 * from the app: the package `own`, and `framework`, which compiled code imports.
 */
export function ownRunes(own: string, framework: string) {
  const files = new Set<string>();
  let root = '';
  const found = (source: string) => [own, framework].some((name) => source === name || source.startsWith(`${name}/`));
  return {
    name: 're-runes:runes',
    enforce: 'pre' as const,
    configResolved(config: { root: string }) {
      root = config.root;
    },
    transform(code: string, id: string) {
      if (/[\\/]node_modules[\\/]/.test(id)) return null;
      const out = ownImports(code, own);
      if (out === code) return null;
      files.add(id.split('?')[0]!);
      return { code: out, map: null };
    },
    async resolveId(this: Resolver, source: string, importer: string | undefined, options: object): Promise<any> {
      if (!importer || !found(source) || !files.has(importer.split('?')[0]!)) return null;
      const skip = { ...options, skipSelf: true };
      return (await this.resolve(source, importer, skip)) ?? this.resolve(source, `${root}/index.html`, skip);
    },
  };
}
