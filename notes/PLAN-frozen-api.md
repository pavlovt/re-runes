# Plan: the public API for 1.0 (M60, criterion 3)

By the reviewer agent (Fable, high) on 2026-12-28, against 05a2782 with b134562 (`@re-runes/core/vite`). For a Sonnet worker, medium effort. It changed no file.

## 1. What is public, per package and entry

Three kinds. The page has one section for each, and the test reads the page.
- **PUBLIC**: imports a person writes. Semver holds.
- **COMPILED**: names that only compiler output imports. Promise: code compiled by 1.a runs on the runtime of 1.b, b >= a. Never for hand-written imports.
- **INTERNAL**: no promise.

**@re-runes/react**
- `.` (the `react-server` condition has the same 10 names): `$state`, `$derived`, `$effect`, `$inspect`, `untrack`, `batch`, `getAbortSignal`, `useFactory`, `createContextStore`, type `StoreProviderProps`.
- `./reactivity`: `ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL`, `ReactiveURLSearchParams`, `MediaQuery`, `Persisted`, `Resource`, `SearchParam`, `persisted`, `resource`, `searchParam`, `entryState`, `createSubscriber`; types `PersistedOptions`, `ResourceOptions`, `ResourceContext`, `ResourceDehydrated`, `ResourceIdle`, `SearchParamOptions`.
- `./reactivity/window`: `innerWidth`, `innerHeight`, `outerWidth`, `outerHeight`, `scrollX`, `scrollY`, `screenLeft`, `screenTop`, `online`, `devicePixelRatio`.
- `./devtools`: `devtools`, type `DevtoolsOptions` (today also `applyState`, `connectDevtools`, type `DevtoolsState`: see R1).
- `./query`: `createQuery`, `createMutation`, `setQueryClient`; types `CreateQueryOptions`, `CreateMutationOptions`, `QueryState`, `MutationState`.
- `./next`: `withReRunes`. `./next/navigation`: `useSearchParam`, types `UrlParam`, `SearchParamOptions`.
- `./vite`, `./rollup`, `./esbuild`, `./webpack`, `./rspack`: `default`, no options. `./eslint`: `default`.
- COMPILED `./internal` (both conditions, 37 names, all emitted by `packages/react/src/transform/index.ts`): `accessors`, `assertNotRendering`, `computed`, `derivedField`, `effect`, `effectRoot`, `field`, `fresh`, `inspect`, `isTracking`, `lazy`, `moduleStart`, `moduleEnd`, `moduleWait`, `moduleResume`, `proxy`, `raw`, `rawField`, `snapshot`, `state`, `trace`, `update`, `updatePre`, `useDerivedRune`, `useEffectRune`, `useInspectRune`, `useModuleFunction`, `useModuleRune`, `usePreEffectRune`, `useRawRune`, `useRuneScope`, `useStateRune`, `useWritableDerivedRune`, `withRunes`; types `StateRune`, `DerivedRune`, `RuneScope`.
- INTERNAL: `dist/next-loader.*` (built, not in `exports`), chunks.

**@re-runes/vue**
- `.`: the four runes, `untrack`, `batch`, `getAbortSignal`, `createContextStore`, `hydration`.
- `./reactivity`, `./reactivity/window`: the same 20 and 10 names as React. `./devtools`: `devtools`, type `DevtoolsOptions`.
- `./vite`: `default`, type `ReRunesPlugin`.
- COMPILED `./internal`: `effect`, `effectPre`, `effectRoot`, `inspect`, `snapshot`, `trace`, `tracking`, `writableDerived`. Own use, not promised: `batch`, `getAbortSignal`, `untrack`, type `ComputedRef`.
- COMPILED `./guarded` (server builds): `ref`, `shallowRef`, `reactive`, `computed`, `markRaw`, `moduleStart`, `moduleEnd`, `moduleWait`, `moduleResume`. Client output imports the first five from `vue` itself.

**@re-runes/angular**
- `.`: the four runes, `untrack`, `batch`, `getAbortSignal`, `provideRunes`. `./server`: `provideRunesServer`.
- `./reactivity`, `./reactivity/window`, `./devtools`: as Vue.
- COMPILED `./internal`: `ref`, `shallowRef`, `reactive`, `computed`, `writableDerived`, `effect`, `effectPre`, `effectRoot`, `snapshot`, `inspect`, `tracking`, `moduleStart`, `moduleEnd`, `moduleWait`, `moduleResume`. Own use: `batch`, `getAbortSignal`, `untrack`, `lifetime`, `deep`.
- PUBLIC, not TypeScript: `builders.json` (`application`, `dev-server`, `karma`, `unit-test`, `browser`, `webpack-dev-server`, `webpack-karma`), `collection.json` (`ng-add`).

**@re-runes/core** (`.`, `./reactivity`, `./reactivity/window`, `./devtools`, `./vite`) and **@re-runes/transform**: INTERNAL as whole packages. The framework packages pin both at the exact version, and `packages/core/README.md:13` already says so for the root. Listed by entry only, no names.

Also promised, and to be written on the page:
- Rune forms: `$state`, `$state.raw`, `$state.snapshot`, `$derived`, `$derived.by`, `$effect`, `$effect.pre`, `$effect.root`, `$effect.tracking`, `$inspect`, `$inspect(...).with`, `$inspect.trace` (not Angular: its `$inspect` type has no `trace`).
- Runes are imported from the package by name; shared state goes in files matching `/\.rune\.[cm]?[jt]sx?$/`.
- ESLint: plugin namespace `re-runes`, rules `no-factory-in-render` and `no-snapshot-mutation` (no options), `configs.recommended`.
- CommonJS form of the plugin entries is `require(...).default` (`dist/vite.cjs` ends in `exports.default = reRunes`).
- `node_modules/@re-runes/<fw>/docs/{ai-rules,vue-ai-rules,angular-ai-rules}.md`: the AGENTS.md blocks in the docs point there.
- What `persisted` wrote to storage (`value`, or `{ version, value }`) stays readable.
- The `re-runes: ` prefix of warnings (the terminal plugin and the AI rules key on it).

Not promised, to be said on the page: message texts, the exact text of compiled output and source maps, type names that are not exported (`Declare`, `Inspection`, `ReactiveValue`), `[COPY]` members, `dist/` paths, the hooks and count of the plugins `reRunes()` returns.

## 2. Shape of the page and of the test

**Page**: `D:\work\small\re-runes\docs\api.md`, linked under "Reference" in `docs/README.md` (the site's nav, `llms.txt` and the npm packages take it from there). No `ts` code fences, or valid ones: `packages/*/test/docs.test.ts` type-check every fence.

Sections, in an order the test can parse:
1. The promise, and the three kinds.
2. `## The runes`: a table, form by framework.
3. `## Public exports`: one `### ` heading per entry, the specifier in a code span. One heading may carry several specifiers (`### \`@re-runes/react/reactivity\`, \`@re-runes/vue/reactivity\`, \`@re-runes/angular/reactivity\``), which gives parity of the three by construction. Below it one line per name: `- \`name\`: …` or `- type \`Name\`: …`.
4. `## Build tools`: plugin entries (each with `- \`default\``), `withReRunes`, ESLint rules and configs, Angular builders and `ng-add`.
5. `## For compiled code only`: the same heading and list form, plus one line `Own use: \`a\`, \`b\`` per entry.
6. `## Internal`: `- \`@re-runes/core\`` and so on, entries only.
7. `## Not promised`, and the version policy (Q3, Q7).

**Test**: a helper in one place (`packages/core/test/api.ts`, beside `built.ts`; TypeScript, takes `ts` as a parameter because Angular has TypeScript 6 and the rest 5.9) and a thin `test/api.test.ts` in each of the five packages, after `assertBuilt()`. A root `.mjs` helper would fail `tsc`: the tests are in `include` and there is no `allowJs`.

Extraction that worked on the present `dist`:
```
program = ts.createProgram(files, { moduleResolution: Bundler, module: ESNext, target: ES2022, skipLibCheck: true, noEmit: true, types: [] })
checker.getExportsOfModule(checker.getSymbolAtLocation(sourceFile)).map(s => {
  const t = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s
  return { name: s.name, kind: t.flags & ts.SymbolFlags.Value ? 'value' : 'type' }
})
```
The kind matters: a class turned into a type keeps its name.

Checks:
1. The keys of `exports` in package.json equal the entries the page gives for that package, over all three kinds. A new entry fails until it is on the page.
2. For each PUBLIC entry: names and kinds in `dist/<entry>.d.ts` equal the page, both ways.
3. For each COMPILED entry: dist equals compiled list plus own-use list.
4. Every condition of an entry (`react-server`) and its `.d.cts` have the same names as the default `.d.ts`.
5. Compile the existing fixtures (`packages/react/test/transform/fixtures`, `packages/vue/test/sources`, `packages/angular/test/sources`) and require every name imported from `<pkg>/internal` or `vue/guarded` to be on the compiled list. One direction only: a name that no compiler emits any more stays on the page, older output imports it.
6. `Object.keys(plugin.rules)` and `Object.keys(plugin.configs)` of the ESLint plugin, and the keys of `builders.json` and `collection.json`, equal the page.

## 3. Renames and removals before 1.0

Verified in the code. All are breaking only for undocumented use, so one 0.15.0 with a changeset covers them.

- **R1 React `./devtools` passes on core's internals. Do.** `packages/react/src/devtools.ts:7` is `export *`, so `applyState`, `connectDevtools` and `DevtoolsState` are public in React only; no doc names them. Export `devtools` and `DevtoolsOptions` by name. Also replace `export *` in `packages/react/src/reactivity.ts` and `window.ts` with name lists: same surface, but an addition to core no longer becomes React API by itself. Cost: three small files.
- **R2 ESLint rule `no-shared-call-in-render`. Remove.** Deprecated since 0.2.0 and reports nothing (`packages/react/src/eslint.ts:344-361`, `docs/eslint.md:57`, `test/eslint.test.ts:122-128`). After 1.0 it cannot go for a whole major. Cost: rule, doc section, test, a migration line; a config that names it gets ESLint's unknown-rule error.
- **R3 Vue `./guarded` to `./internal/guarded`. Do.** It is a compiled-only entry with a public-looking name. Then one rule holds: a path with `/internal` is not for people. Cost: the `exports` key, `GUARDED` in `packages/vue/src/transform.ts:11`, tsconfig `paths`, the tests that name it; the dist file can keep its name. SSR output compiled by 0.x stops resolving.
- **R4 Plumbing in the public class types of `./reactivity`, in all three frameworks. Do the code fix.**
  - `Persisted`'s constructor takes `key: string | (() => string | undefined)` (`packages/core/src/persisted.ts:68`) and has `reload()` (`:128`); both serve only `entryState` (`:311`, `:330`).
  - `ReactiveURLSearchParams.attach` and `.follow` are public statics (`packages/core/src/reactivity.ts:388`, `:393`), called only by `ReactiveURL` (`:532`, `:543`).
  - Make them module-private. Cost: core only, two files, two tests to adapt (`core/test/persisted.test.ts:346-350`, `subscriber.test.ts:398`).
  - On the page in any case: `Persisted`, `Resource` and `SearchParam` are made by `persisted()`, `resource()`, `searchParam()`, `entryState()`; `new` and `instanceof` on them are not promised. Vue's `entryState` returns core's object, not an instance of Vue's `Persisted` (`packages/vue/src/reactivity.ts:94-96`). No doc uses `new` on these three.
- **R5 Vue `searchParam` lacks the `{ default: null }` overload (reproduced). Add it.** `searchParam('q', { default: null })` is TS2769 with `@re-runes/vue/reactivity` and compiles with core and Angular; `docs/reactivity.md:219` documents it. Add at `packages/vue/src/reactivity.ts:106-107`, and to React's `useSearchParam` (`packages/react/src/next-navigation.ts:62-63`), which has the same two overloads. Additive, with a type test.
- **R6 Return types of the Vite plugins. Change to plain arrays.** Vue returns the tuple `[compiler: ReRunesPlugin, terminal: TerminalWarningsPlugin]`: a third plugin in 1.x would change the type, and it names a type of the internal `@re-runes/core/vite`. React returns `(vite.Plugin<any> | TerminalWarningsPlugin | vite.Plugin<any>[])[]`. Type both as an array, and say on the page that only "goes into `plugins`" is promised; `ReRunesPlugin` stays exported but its members are not promised. Cost: two `vite.ts` files and the plugin tests that index the result.
- **R7 Leftovers on the internal entries. Drop one, list the rest.** Vue's `export type { ComputedRef }` (`packages/vue/src/internal.ts:271`) is used nowhere in the repository: drop it. Angular's `deep` is exported only for `test/deep-leak.test.ts:2`, and `lifetime` for `bridge.ts:10`: list them as own use, no code change.
- **R8 The three Angular webpack builders. Keep, with a limit on the page.** They load `@angular-devkit/build-angular/src/builders/…` by deep path (`packages/angular/src/builders/browser.ts:13`), which Angular has deprecated. Promise them "while the Angular in use has them".
- **Can wait, additive**: `ReactiveMap.getOrInsert` and `getOrInsertComputed` are typed and always there in Vue (`packages/vue/src/reactivity.ts:25-33`), but in core only when the engine has them and not in the types (`packages/core/src/reactivity.ts:74-89`); `$inspect.trace` for Angular; exporting the type `ReactiveValue`.
- **Looked at, keep**: Vue `hydration` against Angular `provideRunes`; `createContextStore` not in Angular and `useFactory` only in React; `Widen` in Vue's `$state` type; `RUNE_FILE` exported by transform and unused by Vue and Angular.

## 4. Questions only the owner can decide

1. **Is compiled output promised across 1.x (the COMPILED kind)?** Recommended: yes. The React plugins never compile `node_modules` and have no option for it (`packages/react/src/unplugin.ts:50`), so a library that uses runes can only ship compiled code, which then meets a later runtime. 0.14.0 already kept `moduleStart` and `moduleEnd` callable by older output. The price: in 1.x a helper may be added, never removed or given another call shape.
2. **Are `@re-runes/core` and `@re-runes/transform` internal as whole packages?** Recommended: yes, and say so in `packages/core/README.md:14` and `packages/transform/README.md:12-27` ("For a framework package" reads as an invitation). Otherwise `Target` and 87 names of core's root are frozen.
3. **May a minor raise a minimum (Node, a peer) once upstream has ended its support, and is support for a new framework major a minor?** Recommended: yes to both, written on the page. Without it Babel 8 (Node ^22.18 or >=24.11, against `engines` `^20.19.0 || >=22.12.0`) and every Angular major need 2.0.
4. **Is a new compile error in a minor allowed?** Most breaking entries of 0.x are of that kind. Recommended: only for code that was already wrong at run time; anything else waits for a major.
5. **R2**: remove the deprecated ESLint rule, which breaks configs that name it?
6. **R3**: rename `@re-runes/vue/guarded`?
7. **R4**: the code fix, or only the sentence on the page?

Not verified:
- A plain-array plugin type (R6) against the `PluginOption` of Vite 5 to 8: needs a type test in both packages.
- Whether the fixtures of check 5 reach every helper name: the check is one-directional on purpose.
- Whether a bundler cache (Next, Turbopack) can hand old compiled output to a new runtime: a second reason for question 1, not checked.
- Not read in full: `packages/react/src/transform/index.ts` (helper call sites only), core's sources beyond the cited lines, the examples, the changelogs, most docs pages. The worker should check the rune table against `packages/transform/src/transform.ts:390-416` and React's `transform/index.ts:238-246, 1230-1238`.
