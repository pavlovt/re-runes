# @re-runes/core

The runtime that [re-runes](https://github.com/pavlovt/re-runes) is built on: a small push-pull signal graph, the proxies behind `$state`, effects and their owners, and the reactive built-ins (`ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL`, `persisted`, `searchParam`, `resource`, `MediaQuery`, the window values) and the Redux DevTools bridge.

It knows no framework. Most people want a framework package instead:

- [`@re-runes/react`](https://www.npmjs.com/package/@re-runes/react): Svelte 5 runes for React.
- [`@re-runes/vue`](https://www.npmjs.com/package/@re-runes/vue): Svelte 5 runes for Vue.
- [`@re-runes/angular`](https://www.npmjs.com/package/@re-runes/angular): Svelte 5 runes for Angular.

Import one thing from it in an app: `@re-runes/core/runes`, for [a rune file that several frameworks compile](https://github.com/pavlovt/re-runes/blob/main/docs/frameworks.md#one-rune-file-for-several-frameworks). Its other entries are internal to re-runes: they can change in any version. What is promised is in [the public API](https://github.com/pavlovt/re-runes/blob/main/docs/api.md).

- `@re-runes/core`: the graph, proxies and effects that framework packages use.
- `@re-runes/core/reactivity`, `@re-runes/core/reactivity/window` and `@re-runes/core/devtools`: what the framework packages pass on under their own names, such as `@re-runes/react/reactivity`.

MIT licensed.
