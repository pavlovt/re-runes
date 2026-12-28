# Plan: development warnings in the terminal (M59, first part)

2026-12-28, against `13508a2`. For a Sonnet worker, high effort.

## The finding that decides the design

The current tools already print the browser's warnings in the terminal. Our warnings are plain `console.warn` calls
that start with `re-runes: `, so they arrive with no code of ours. Only older versions leave a gap.

| tool | version | what happens today | checked by |
| :-- | :-- | :-- | :-- |
| Vite | 8 | `server.forwardConsole`: warnings, errors and unhandled errors. **On by default only when Vite detects an AI agent** (`AI_AGENT`, `CLAUDECODE`, `CURSOR_AGENT`, ...) | run, 8.4.6, with and without an agent |
| Vite | 5, 6, 7 | nothing | read and run, 5.4.21, 6.4.6, 7.3.8 |
| Next | 16.2 and later | `logging.browserToTerminal`, on for warnings and errors, agent or not | run, 16.2.12 (Turbopack), 16.5.1 (both bundlers) |
| Next | 16.1 | not in the terminal, but in `.next/dev/logs/next-development.log` | run, 16.1.7 |
| Next | 15.4 to 16.1 | `experimental.browserDebugInfoInTerminal`, off by default. `true` forwards `console.log` too, and has no level | run, 15.4.11 (webpack); the others read |
| Next | 15.0 to 15.3 | nothing | read, 15.0.8, 15.2.9, 15.3.9 |
| Angular | `@angular/build` 22.1 and later | uses Vite 8 and leaves its default: printed when an agent is detected | run, 22.3 |
| Angular | 22.0 | pins Vite 7.3: nothing | the pins on npm |

"Run" means a small app in headless Edge that logs a `re-runes: ` warning, without re-runes itself. Versions that are
not in `node_modules` were downloaded from npm to a scratch folder.

## Channel for each tool

**Vite 8, Next 16.2+, Angular 22.1+: the tool's own forwarding. No code.** A channel of ours would print each warning
twice. Do not turn the option on for people: `false` is their choice, and Vite's default is meant for this use.

**Vite 5 to 7: a dev-only plugin that uses Vite's own websocket.** It adds a few lines to the end of Vite's client
module (`/@vite/client`). They wrap `console.warn` and send the text of messages that start with `re-runes: ` with
`createHotContext(...).send(...)`. The server listens with `server.ws.on` and prints with `server.config.logger.warn`.
The prototype below passed on 5.4.21, 6.4.6 and 7.3.8, also for a warning logged before the socket was open.

It is on only when an agent is detected, as in Vite 8. The reason: a wrapped `console.warn` makes the browser show
Vite's client as the source line of *every* warning of the app, which a person at the devtools would notice.

**Next before 16.2: documentation only.** See "Left out".

Why the other channels lose:

- **A send in the runtime** (`warn()` in core that also calls a global hook): adds bytes to every app's dev build and
  touches all twelve warning calls. Angular has 17 B left, Vue 90 B. It gains nothing where the tool forwards already.
- **`transformIndexHtml`**: never runs for apps without an `index.html` (Nuxt, TanStack Start).
- **An import added to each compiled module**: changes the transform's output and its fixtures, and the Vue plugin
  returns a `.vue` file, which cannot take a line at its end.
- **`fetch` to a middleware**: needs a URL that respects `base`, and is open to any page. The websocket has neither problem.

## What a production build does

Nothing changes there. The plugin has `apply: 'serve'`, so Vite drops it from a build, and the added lines go only
into Vite's dev client, which is never bundled. No runtime file changes. The guards on the warnings stay as they are.

## Files to change

1. **`packages/core/src/vite.ts`** (new): `terminalWarnings()`, below. In core because both plugins depend on core;
   React does not depend on `@re-runes/transform`. Write the plugin's type out, as `packages/vue/src/vite.ts` does:
   core gets no dependency on Vite. Declare `process` as the other core files do.
2. **`packages/core/tsup.config.ts`** and **`packages/core/package.json`**: the entry, and the export `./vite` in the
   same shape as `./devtools`. Say in the file's first comment that it is internal, for the M60 list of public API.
3. **`packages/react/src/vite.ts`**: return `[unplugin.vite(), terminalWarnings()]`. Not in `unplugin.ts`: its filter
   skips `node_modules`, where Vite's client is, and the other bundlers do not need this.
4. **`packages/vue/src/vite.ts`**: return `[<the plugin of today>, terminalWarnings()]`. `ReRunesPlugin` stays the type
   of the first one.
5. **Tests that call the Vue plugin directly** take the first item: `plugin.test.ts:11` and `docs.test.ts:19`.
   `packages/vue/vitest.config.ts` needs no change, since Vite flattens arrays.
6. **`docs/ai-rules.md`, `docs/vue-ai-rules.md`, `docs/angular-ai-rules.md`**: a short part, "Warnings of the browser in
   the terminal": what is printed and when, and how to turn it on without a detected agent (Vite 8:
   `server.forwardConsole: true`; Vite 5 to 7: start with `AI_AGENT=1`). React page also: Next 16.2+ needs nothing,
   16.1 has the log file, 15.4 to 16.1 have the experimental option, 15.0 to 15.3 have nothing. Angular page: 22.1+.
   Edit the root `docs/` only; `packages/*/docs` are copies.
7. **`.changeset/`**: a minor.

`packages/react/src/next.ts` and everything in `packages/angular/src` stay as they are.

### The prototype

```js
// The names std-env 4.3.0 reads, which Vite 8 uses. AI_AGENT is the general one.
const AGENTS = ['AI_AGENT', 'CLAUDECODE', 'CLAUDE_CODE', 'CURSOR_AGENT', 'GEMINI_CLI', 'CODEX_SANDBOX', 'CODEX_THREAD_ID',
  'COPILOT_AGENT', 'COPILOT_CLI', 'OPENCODE', 'AUGMENT_AGENT', 'REPL_ID'];
const CLIENT = /\/vite\/dist\/client\/client\.mjs$/;
const PATCH = `
{
  const hot = createHotContext('/@re-runes/terminal'), warn = console.warn;
  console.warn = (...args) => {
    warn(...args);
    if (typeof args[0] === 'string' && args[0].startsWith('re-runes: ')) hot.send('re-runes:warn', args[0]);
  };
}
`;

export function terminalWarnings() {
  let on = false;
  return {
    name: 're-runes:terminal',
    apply: 'serve',
    configureServer(server) {
      // Vite 8 forwards the console itself, or was told not to.
      on = !('forwardConsole' in server.config.server) && AGENTS.some((name) => process.env[name]);
      if (!on) return;
      server.ws.on('re-runes:warn', (text) => {
        // The text comes from a browser: no control characters in the terminal, and a limit.
        const safe = String(text).replace(/[^\n\x20-\x7e\xa0-\uffff]/g, '').slice(0, 2000);
        server.config.logger.warn(`[browser] ${safe}`, { timestamp: true });
      });
    },
    transform(code, id) {
      if (!on || !CLIENT.test(id.split('?')[0].replaceAll('\\', '/'))) return;
      // Not the client we know: leave it alone.
      if (code.includes('function createHotContext')) return { code: code + PATCH, map: null };
    },
  };
}
```

`createHotContext` is an internal name of Vite's client, but the lines of 5, 6 and 7 get only fixes now, and if
it went missing the plugin would do nothing.

### Cost, gzipped (estimates from the prototype; run `npm run size` after the build)

| package | now | adds | budget |
| :-- | --: | --: | --: |
| core | 28463 | about 700 | 30000 |
| react | 46565 | about 70 | 48000 |
| vue | 10910 | about 40 | 11000 |
| angular | 7483 | 0 | 7500 |

This is code of the Vite plugin. Apps ship none of it. No budget has to rise. With the code in the Vue package instead,
Vue would go over its budget.

## Left out, on purpose

- **Angular: no code.** 22.1 and later work already. For 22.0, updating is the answer.
- **Next 15.0 to 16.1: no code.** 15.0 to 15.3 would need a server of our own beside Next's. For 15.4 to 16.1,
  `withReRunes` could set the experimental option, but that prints every `console.log` of the app as well.
- **webpack, Rspack, Rollup and esbuild setups, and Angular's webpack builder**: no common channel to the terminal.
- **`$inspect` output and errors.** Only warnings are asked for. Vite 8 and Next forward errors themselves.
- **Warnings on the server**: they are in the terminal already.

## Tests

1. **`packages/core/test/vite.test.ts`**, with a fake server and `vi.stubEnv` (clear all of `AGENTS` first: the tests may
   run inside an agent):
   - no agent: no listener, and `transform` leaves the client alone;
   - `forwardConsole` in the resolved server config, `false` too: the same;
   - an agent and no `forwardConsole`: the client gets the lines, also with a Windows path and a `?v=` query; another
     module, and a client without `createHotContext`, do not;
   - a message prints once through `logger.warn`, without control characters and cut at 2000;
   - run `PATCH` with a fake `createHotContext` and console: `re-runes: ` text is sent, other text and objects are not,
     and the original `warn` gets every call.
2. **The array in both packages**: the default export gives two plugins, the second with `apply: 'serve'`.
3. **Production**: a Vite `build` of a fixture with `AI_AGENT=1` has no `re-runes:warn` in its output
   (`packages/react/test/bundlers`; a build of the Vue fixture likewise).
4. **Every warning keeps the prefix**: a test that reads `packages/*/src` and fails when a `console.warn(` text does not
   start with `re-runes: `. All twelve do now.
5. **By hand, once, in the report**: a real app with the built packages on Vite 5, 6 and 7 with `AI_AGENT=1`, one line
   for each warning; and Vite 8, one line and not two. A CI job for old Vite versions is not worth its time.

Then `npm run build`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run size`.

## Not verified

- Nuxt and TanStack Start on Vite 5 to 7. They should work, since they load Vite's client; try one in test 5.
- Next 15.5 and 16.0, and 15.4 with Turbopack: the option was read, not run.
  16.0 also contains the code of the log file; whether it writes one was not tried.

## Questions for the owner

1. **Is Vite 5 to 7 worth the code?** Without it, M59 is documentation and the prefix test. *Recommendation: yes.* Those
   versions are supported, the cost is one small dev-only file, and it can be deleted when support for Vite 7 ends.
2. **Only when an agent is detected, or always?** *Recommendation: only then*, as Vite 8 does, because of the source
   line in the devtools. The price is a list of names to keep, and a dev server that a person started in their own
   terminal prints nothing unless `AI_AGENT` is set.
3. **Next 15.4 to 16.1: document the experimental option, or let `withReRunes` set it?** *Recommendation: document it.*
4. **The React and Vue Vite plugins return an array instead of one plugin.** `plugins: [reRunes()]` works as before; code
   that reads `reRunes().name` breaks. *Recommendation: accept it* before 1.0.
