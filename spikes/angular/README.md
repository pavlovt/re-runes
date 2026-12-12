# Angular spike (M24)

Throwaway prototype for [M24 in the roadmap](../../ROADMAP.md): Svelte runes for Angular 22. It is not a package and is not part of the workspace. M25 replaces it with `packages/angular`; delete this folder when that lands.

- `builders/`: a wrapper around Angular's `application` and `dev-server` builders (set in `angular.json`). `hook.cjs` patches `ts.sys.readFile` of the app's TypeScript so that the transform sees each `.ts` file before Angular's compiler; `wrap.cjs` reports a mistake in a file (a `RuneError`) as a failed build. `src/` is a copy of `packages/vue/src/transform.ts` changed for Angular (names of the packages, one import module, and a field's declared type moved to its accessors and to the helper's type argument, because Angular type-checks what the transform writes). `runes-transform.cjs` is built from it by `sh build-transform.sh`.
- `src/runes/internal.ts`: the runtime on Angular's signals (a handle with `.value`, `linkedSignal` for an assigned `$derived`, `afterRenderEffect` for `$effect`, `createWatch` for effects in `$effect.root`, core's proxy for deep state with `proxyVersion` bridged to one signal per root). `server.ts`: the request guard (`AsyncLocalStorage` set by an environment initializer). `index.ts`: the rune stubs, for types.
- `src/app/`: a counter, a class, a todo list and a cart in `todos.rune.ts`, a service with rune fields, a child with `input()`.
- `e2e.mjs <url>` runs the checks in Chromium (Playwright from `examples/vite`); `serve.mjs <port>` serves `dist/app/browser` for a build without SSR.

To run it: `npm run build` at the repository root, then `npm install` and `sh build-transform.sh` here, then `npx ng serve --port 4300` and `node e2e.mjs http://localhost:4300`. For SSR: `npx ng build`, then `NG_ALLOWED_HOSTS=localhost PORT=4302 node dist/app/server/server.mjs`.

`ng add @angular/ssr` cannot read a project whose builder is not Angular's: put `@angular/build:application` and `@angular/build:dev-server` back in `angular.json` for the schematic.
