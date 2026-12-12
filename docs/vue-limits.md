# Vue limits

What `@re-runes/vue` does not do, or does differently from what you might expect. It is version 0.7, the newest of the three packages; the React package has had much more use.

## Not available

- **No request guard.** A write to module state during a server render is not caught. See [Server rendering with Vue](vue-server-rendering.md#what-is-missing-the-request-guard).
- **`$effect.tracking` and `$inspect.trace`** are compile errors.
- **`entryState` and the Redux DevTools bridge** are not available.
- **No ESLint plugin.** None of the React rules apply, and no Vue rule has been found to be needed.

## Build tools

- **Vite only.** Nuxt and webpack are not tried.
- A file is changed only if it imports from `@re-runes/vue`.
- Source maps are produced and have not been checked in a browser.

## In code

- **`vue-tsc` and literals.** A `let` declared with a literal, `let on = $state(true)`, is a constant `true` in a template, as for a plain `let`. Write `$state<boolean>(true)`.
- **A rune cannot be destructured**, and a `$state` that is assigned in its file, or a `$derived`, cannot be exported as a variable.
- **Effects** run in the browser only, after the DOM changes. `$effect.pre` runs before.
- **Vue devtools.** Accessors on a class prototype may show as nothing in the devtools.

## Not tried

- The conformance samples from Svelte's rune tests have not been ported.
- A real server render with the package. The prototype did one, and hydration is tested in jsdom.
