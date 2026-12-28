---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

Clean-ups of the public API before 1.0, which can break code that used what no page named:

- React: `@re-runes/react/devtools` exports `devtools` and `DevtoolsOptions` alone, no longer `applyState`, `connectDevtools` and `DevtoolsState`.
- React: the ESLint rule `re-runes/no-shared-call-in-render`, which has reported nothing since 0.2.0, is removed. Take it out of a config that names it.
- Vue: the entry that server builds import is now `@re-runes/vue/internal/guarded`, no longer `@re-runes/vue/guarded`. Build the server code again.
- Vue: `@re-runes/vue/vite` no longer exports the type `ReRunesPlugin`. Its plugin is typed as `{ name: string }[]`.
- `Persisted` no longer shows `reload()` or takes a function as its key, and `ReactiveURLSearchParams` no longer has the static `attach` and `follow`.
- React and Vue: the Vite plugin is typed as a list of plugins (`{ name: string }[]`). It goes into `plugins` as before.

`searchParam` of Vue and `useSearchParam` of React take `{ default: null }` in TypeScript, as the documentation says.
