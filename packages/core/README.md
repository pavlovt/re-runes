# @re-runes/core

The runtime that [re-runes](https://github.com/pavlovt/re-runes) is built on: a small push-pull signal graph, the proxies behind `$state`, effects and their owners, and the reactive built-ins (`ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL`, `persisted`, `searchParam`, `resource`, `MediaQuery`, the window values) and the Redux DevTools bridge.

It knows no framework. Most people want a framework package instead:

- [`@re-runes/react`](https://www.npmjs.com/package/@re-runes/react): Svelte 5 runes for React, Vue and Angular.
- [`@re-runes/vue`](https://www.npmjs.com/package/@re-runes/vue): Svelte 5 runes for Vue.
- [`@re-runes/angular`](https://www.npmjs.com/package/@re-runes/angular): Svelte 5 runes for Angular.

The package has these entries:

- `@re-runes/core`: the graph, proxies and effects that framework packages use. It has no promise of stability: do not import it from an app.
- `@re-runes/core/reactivity`, `@re-runes/core/reactivity/window` and `@re-runes/core/devtools`: what the framework packages pass on under their own names, such as `@re-runes/react/reactivity`.

MIT licensed.
