# @re-runes/angular

Svelte 5 runes (`$state`, `$derived`, `$effect`) for Angular 22 and later.

```ts
import { Component } from '@angular/core';
import { $derived, $state } from '@re-runes/angular';

@Component({
  selector: 'app-counter',
  template: `<button (click)="count = count + 1">{{ count }} doubled is {{ double }}</button>`,
})
export class Counter {
  count = $state(0);
  double = $derived(this.count * 2);
}
```

Plain fields and plain assignment. A compiler turns runes into Angular's own `signal`, `computed`, `linkedSignal` and `afterRenderEffect`, so templates, `computed`, `input()` and OnPush or zoneless change detection follow them like any other signal.

```powershell
ng add @re-runes/angular
```

`ng add` installs the package and sets the builders of the targets that use `@angular/build:application`, `:dev-server`, `:karma` or `:unit-test` to `@re-runes/angular:application`, `:dev-server`, `:karma` and `:unit-test`. They take the options of Angular's own and run the compiler before Angular's, which has no place for a plugin that sees the source. In an app with a server it also adds `provideRunesServer()` to the server config, so that a write to shared state while a request renders is refused.

## Shared state

```ts
// cart.rune.ts
import { $state } from '@re-runes/angular';

export const cart = $state({ items: [] as string[] });
```

```ts
import { Component } from '@angular/core';
import { cart } from './cart.rune';

@Component({
  selector: 'app-cart',
  template: `<button (click)="cart.items.push('apple')">{{ cart.items.length }} in cart</button>`,
})
export class Cart {
  cart = cart;
}
```

No service, no provider. For state of one request or one part of the app, use a class with rune fields in an `@Injectable({ providedIn: 'root' })` service (a root service is made for each server request).

## What runs on what

| Rune | Angular |
| --- | --- |
| `count = $state(0)` | a private `signal` with a getter and a setter, so `{{ count }}` is tracked |
| `$state({…})`, `$state([…])` | a deep proxy of `@re-runes/core`, followed through one signal for the whole object |
| `$state.raw(v)` | a signal that does not look inside |
| `$derived(e)`, `$derived.by(fn)` | `computed`. One that is assigned is a `linkedSignal` |
| `$effect(fn)` | `afterRenderEffect`, with the cleanup `fn` returns. In a constructor or a field initializer; not on the server |
| `$effect.pre(fn)` | `effect` |
| `$effect.root(fn)` | effects that no component owns, without an injector. It returns what stops them |
| `$state.snapshot(x)` | a plain copy |
| `$inspect(a, b)` | logs in development, and `.with(fn)` calls `fn` |

`untrack`, `batch` and `getAbortSignal` are imported from `@re-runes/angular`.

## Reactive built-ins

`@re-runes/angular/reactivity` has `ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL`, `ReactiveURLSearchParams`, `persisted`, `searchParam`, `resource`, `MediaQuery` and `createSubscriber`. `@re-runes/angular/reactivity/window` has `innerWidth`, `scrollY`, `online` and the other window values. They work as in `@re-runes/react`, with `.current` for values. [`resource`](https://github.com/pavlovt/re-runes/blob/main/docs/resource.md) is server data as state: a fetch that follows state, with `loading`, `error` and a cache. A value follows the browser for as long as the component or service that made it lives, and for ever when it is made at module level.

## Server rendering

Add `provideRunes()` to the app config, so that while hydrating, values from the browser first give what the server gave, and `provideRunesServer()` from `@re-runes/angular/server` to the server config. It is the request guard: module state is shared by every request, so a write to it while a request renders is refused, as in `@re-runes/react`.

```ts
// app.config.ts
providers: [provideRunes(), provideClientHydration()];

// app.config.server.ts
providers: [provideServerRendering(withRoutes(serverRoutes)), provideRunesServer()];
```

## What is different from Svelte, and from `@re-runes/vue`

- State lives in class fields and in `*.rune.ts` files: a component has no `let` in a script. A `$state` field of a class has a getter and a setter, which Angular's decorators work with as with any property.
- `$effect` runs in the browser only, after Angular has rendered. Call it where Angular allows an effect, and do not write the state it reads, or it runs again (Angular reports an infinite change detection). Use `untrack` for a read that must not be followed.
- Changes to a deep object (`$state({…})`) re-run every binding that read that object, not only those that read the part that changed. In an OnPush or zoneless app this only re-runs template functions.
- `$inspect.trace` is an error. `$effect.tracking()` is `true` while a `$derived`, an effect or a template runs, and `false` in a constructor, an event handler and inside `untrack` (in a template it is `true`, as in Svelte). Redux DevTools (`@re-runes/angular/devtools`) shows an object or an array made by `$state`, not a class instance. `entryState` is in `@re-runes/angular/reactivity`. There is no ESLint plugin.
- Effects inside `$effect.root` run in a microtask, so two writes in one tick are one run, and the first run sees what the constructor set.
- A class cannot have a public rune field `n` and a private `#n` together: the compiler keeps the public one in `#n`, and says so. Name the private one differently.
- `application`, `dev-server`, `karma` and `unit-test` have builders, and so have the webpack builders of `@angular-devkit/build-angular`, which Angular has deprecated (`browser`, `webpack-dev-server`, `webpack-karma`). `ng extract-i18n` runs as it is. A rune field cannot be the model of a signal form (`form()` wants a `WritableSignal`): keep a `signal` and read it from runes.
- Parallel TypeScript compilation stays on: the worker that compiles preloads the same patch as the main thread. In a build that compiles in a worker, a file with a mistake is reported as a TypeScript error with the message in it.
- A mistake in a file fails the build with the message and a code frame. Type errors show positions of the compiled text, and the debugger shows it too.
- A monorepo whose packages link `@re-runes/angular` needs `"preserveSymlinks": true` in the build options, so that there is one copy of `@angular/core`.

## For AI coding assistants

An AI coding assistant does not know re-runes from its training, and habits from Svelte or from the framework are wrong here in places. Put this in your project's `AGENTS.md` or `CLAUDE.md`. The page it points to, [Rules for AI coding assistants](https://github.com/pavlovt/re-runes/blob/main/docs/angular-ai-rules.md), ships inside the package since 0.14.0.

```text
This project uses re-runes (@re-runes/angular): Svelte 5 runes for Angular. It is newer than most AI training data, and Svelte or Angular signal habits are wrong here in places.
Before writing or changing code that uses $state, $derived or $effect, read node_modules/@re-runes/angular/docs/angular-ai-rules.md (older versions do not have it: read https://pavlovt.github.io/projects/re-runes/docs/angular-ai-rules/ instead).
The rules that matter most:
- Import the runes by name from '@re-runes/angular'. A rune field is not a signal: use this.count, {{ count }} and count = count + 1, never count() or count.set().
- $effect goes in the constructor or a field initializer. If it writes state it reads, such as a counter, do that in untrack(() => …), imported from '@re-runes/angular'.
- toObservable gets computed(() => this.count); a signal form needs a signal({…}) model, not a rune.
```

## Documentation

- [React, Vue and Angular](https://github.com/pavlovt/re-runes/blob/main/docs/frameworks.md)
- [Getting started with Angular](https://github.com/pavlovt/re-runes/blob/main/docs/angular-getting-started.md)
- [Coming from signals](https://github.com/pavlovt/re-runes/blob/main/docs/angular-coming-from-signals.md)
- [`$derived` and `$effect`](https://github.com/pavlovt/re-runes/blob/main/docs/angular-derived-and-effect.md)
- [Forms and inputs](https://github.com/pavlovt/re-runes/blob/main/docs/angular-forms.md)
- [Recipes](https://github.com/pavlovt/re-runes/blob/main/docs/angular-recipes.md)
- [Server rendering with Angular](https://github.com/pavlovt/re-runes/blob/main/docs/angular-server-rendering.md)
- [Angular limits](https://github.com/pavlovt/re-runes/blob/main/docs/angular-limits.md): read these before relying on it.

MIT licensed.
