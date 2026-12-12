# Vue spike (M22)

Throwaway prototype for [M22 in the roadmap](../../ROADMAP.md): Svelte runes for Vue, as a Vite plugin. It is not a package and is not part of the workspace. M23 replaces it with `packages/vue`; delete this folder when that lands.

- `vue-runes.mjs`: the rewrite of `<script setup>` and `*.rune.ts` (about 230 lines of Babel), and a small runtime for `$effect` and `$state.snapshot`.
- `bridge.js`: a bridge that lets Vue follow values from `@re-runes/core` (option a in M22).
- `src/`: a counter, a cart in a rune file, todos with a class, `v-model` through a child, props, a bridged `MediaQuery` and `ReactiveDate`.
- `e2e.mjs <url>`, `bridge-e2e.mjs <url>`: browser checks (Playwright from `examples/vite`); `ssr.mjs`: server rendering; `unit.mjs`: the class output.

To run it: `npm run build` at the repository root, then `npm install` here, then `npx vite` and `node e2e.mjs http://localhost:5173`.

Known gaps, which M23 must close: no source maps; a type-only declaration of a class field (`n: number;`) is kept and hides the accessors; `export let x = $state(...)` that is assigned is not refused; writable `$derived` is not supported; `$effect` has no `untrack`/`getAbortSignal`.
