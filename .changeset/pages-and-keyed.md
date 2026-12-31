---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

`pages` is a resource for a list that grows page by page. `pages(source, fetcher, { next })` gives the pages so far as `current`, and `more()`, `hasMore` and `loadingMore`. `next` is given the last page, the source value and the pages so far, for an API that takes an offset. Each source value keeps its own list, `update()` reaches every page, and a refetch asks for the pages that are shown in order. With `all: true` every request reads to the end. `bindPages(client)` is the same for an HTTP client, where `next` gives the call of the next page.

`keyed` makes a resource for each key: `const userOf = keyed((id: string) => resource(() => id, fetchUser))`, and `userOf.of(props.id).current` in a component. `of` is no hook and may be called while a component renders. Two components with one key share one request, and a new key never shows the data of the one before. `get(key)` and `values()` are for writes. The function may give a `resource`, a bound one, or `pages`.

An app that uses `resource` alone ships neither.
