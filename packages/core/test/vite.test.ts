import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AGENTS, PATCH, terminalWarnings } from '../src/vite';

const CLIENT = '/app/node_modules/vite/dist/client/client.mjs';
const SOURCE = 'export function createHotContext() {}';

// The tests may themselves be run by an assistant.
beforeEach(() => AGENTS.forEach((name) => vi.stubEnv(name, '')));
afterEach(() => vi.unstubAllEnvs());

/** The plugin, configured for a dev server with these `server` options. */
function serve(options: object = {}) {
  const plugin = terminalWarnings();
  const on = vi.fn<(event: string, listener: (data: unknown) => void) => void>();
  const warn = vi.fn<(message: string) => void>();
  plugin.configureServer({ config: { server: options, logger: { warn } }, ws: { on } });
  return { plugin, on, warn };
}

describe('the warnings of the browser in the terminal', () => {
  it('is for the dev server only', () => {
    expect(terminalWarnings().apply).toBe('serve');
  });

  it('is off when no assistant runs the server', () => {
    const { plugin, on } = serve();
    expect(on).not.toHaveBeenCalled();
    expect(plugin.transform(SOURCE, CLIENT)).toBeUndefined();
  });

  it('is off where Vite forwards the console, or was told not to', () => {
    vi.stubEnv('AI_AGENT', '1');
    for (const forwardConsole of [{ enabled: true }, false]) {
      const { plugin, on } = serve({ forwardConsole });
      expect(on).not.toHaveBeenCalled();
      expect(plugin.transform(SOURCE, CLIENT)).toBeUndefined();
    }
  });

  it("adds its lines to Vite's client, and to nothing else", () => {
    vi.stubEnv('CLAUDECODE', '1');
    const { plugin } = serve();
    expect(plugin.transform(SOURCE, CLIENT)?.code).toBe(SOURCE + PATCH);
    expect(plugin.transform(SOURCE, 'C:\\app\\node_modules\\vite\\dist\\client\\client.mjs?v=1')?.code).toBe(SOURCE + PATCH);
    expect(plugin.transform(SOURCE, '/app/src/client.mjs')).toBeUndefined();
    expect(plugin.transform('export {}', CLIENT)).toBeUndefined();
  });

  it('prints a message once, on one line, without control characters, and cut', () => {
    vi.stubEnv('AI_AGENT', '1');
    const { on, warn } = serve();
    const [event, listener] = on.mock.calls[0]!;
    expect(event).toBe('re-runes:warn');
    listener(`re-runes: \u001b[31mred\u0007\r\n[vite] forged ${'x'.repeat(5000)}`);
    expect(warn).toHaveBeenCalledTimes(1);
    const printed = warn.mock.calls[0]![0];
    expect(printed.startsWith('[browser] re-runes: [31mred [vite] forged xxx')).toBe(true);
    expect(printed).toHaveLength('[browser] '.length + 2000);
  });

  // Anything that reaches the socket can send these: they must neither print nor stop the server.
  it('takes only a text that is a warning of re-runes', () => {
    vi.stubEnv('AI_AGENT', '1');
    const { on, warn } = serve();
    const listener = on.mock.calls[0]![1];
    for (const data of [{ toString: 1 }, ['re-runes: in a list'], null, undefined, 1, 'no prefix', '\nre-runes: late']) listener(data);
    expect(warn).not.toHaveBeenCalled();
  });

  it('sends the warnings of re-runes from the browser, and leaves every warning in its console', () => {
    const send = vi.fn();
    const warn = vi.fn();
    const console = { warn };
    new Function('createHotContext', 'console', PATCH)(() => ({ send }), console);
    console.warn('re-runes: one', 2);
    console.warn('another library');
    console.warn({ re: 'runes' });
    expect(send.mock.calls).toEqual([['re-runes:warn', 're-runes: one']]);
    expect(warn.mock.calls).toEqual([['re-runes: one', 2], ['another library'], [{ re: 'runes' }]]);
  });
});

it('every warning of every package starts with "re-runes: ", or it would not reach the terminal', () => {
  const packages = fileURLToPath(new URL('../../', import.meta.url));
  const calls: string[] = [];
  for (const name of readdirSync(packages)) {
    for (const file of readdirSync(`${packages}${name}/src`, { recursive: true, encoding: 'utf8' })) {
      if (!file.endsWith('.ts') || file === 'vite.ts') continue;
      const source = readFileSync(`${packages}${name}/src/${file}`, 'utf8');
      for (const match of source.matchAll(/console\.warn\(\s*(\S.{0,12})/g)) calls.push(`${name}/${file}: ${match[1]}`);
    }
  }
  expect(calls.length).toBeGreaterThan(5);
  expect(calls.filter((call) => !/: ['"`]re-runes: /.test(call))).toEqual([]);
});
