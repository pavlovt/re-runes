# Design: a list that grows page by page, and a resource for each key

Asked for by the Docmost port (X3, D-5, D-6), the Chartbrew port (C-9) and the Umami port (U-11), 2026-12-31. This is a design: nothing is built. The milestone that builds it writes its decisions into `DESIGN.md`.

## The request, judged

The request proposes `resource.pages((cursor) => call, { next, all? })` and `resource.keyed((id) => call).of(id)` in torioki's binding. What it wants to read and write is right. Four points of its shape are not.

| Proposed | Verdict |
|---|---|
| Both live in torioki's binding | Both live in `@re-runes/core`. Neither names a client. Paging is a rule of `Resource`'s own request and cache, and a keyed map needs the creation guard of `proxy.ts`. torioki adds what it adds for `resource` today, and no more. |
| A property of `resource` | Three exports: `pages`, `bindPages`, `keyed`. A property assigned to `resource` is a side effect to a bundler, so every app with a resource would ship it (the reason M63 gave for "no symbol names a member"). |
| `(cursor) => call` | The source stays `() => call`, and `next` gives the next call. The proposed function runs once for the key and again for each later page, and reads state as it is then. With no reader (`load()`), and in Angular, where the source is followed later than the write, page 2 can belong to another filter than page 1 and is kept under the key of page 1. |
| `keyed((id) => call)` | `keyed((key) => resource)`. One function then serves `resource`, a bound resource and `pages`. |
| `current`, `hasMore`, `loading`, `loadingMore`, `error`, `more()`, writes over all pages, a drop asks for the shown pages in order, `all` | Kept as proposed. |

## API

```ts
// @re-runes/core/reactivity, passed on by the `reactivity` entry of each framework
interface PageContext<C> extends ResourceContext { cursor: C | undefined }   // undefined: the first page
interface PagesOptions<P, C, S> extends ResourceOptions<P[]> {
  next: (last: P, source: S) => C | undefined;   // the cursor after `last`, undefined at the end; pure
  all?: boolean;                                 // every request reads to the end
}
class Pages<P, Current extends P[] | undefined = P[] | undefined, S = unknown> extends Resource<P[], Current, S> {
  readonly hasMore: boolean;       // the list of the source value of now has a page after it
  readonly loadingMore: boolean;   // a request that more() started is running
  more(): Promise<void>;           // never rejects, as refetch()
}
function pages<P, C>(fetcher: (context: PageContext<C>) => Promise<P>, options: PagesOptions<P, C, never>): Pages<P, P[] | undefined, never>;
function pages<S, P, C>(
  source: () => S,
  fetcher: (source: Exclude<S, ResourceIdle>, context: PageContext<C>) => Promise<P>,
  options: PagesOptions<P, C, Exclude<S, ResourceIdle>>,
): Pages<P, P[] | undefined, Exclude<S, ResourceIdle>>;
// With `initial: P[]`, `Current` is `P[]`, as for `resource`.

// Bound to a client: the cursor is the next call, and `ResourceClient` does not change.
function bindPages<Call>(client: ResourceClient<Call>): BoundPages<Call>;
interface BoundPages<Call> {   // P is named, or carried by `~data` of the call, as for `BoundResource`
  <P>(source: () => Call | ResourceIdle, options: PagesOptions<P, Call, Call>): Pages<P, P[] | undefined, Call>;
}

interface Keyed<K, R> {
  of(key: K): R;                // the member of a key, made the first time; may be called while a component renders
  get(key: K): R | undefined;   // the member if it was made: for a write or an event that should make none
  values(): R[];                // every member that is kept: for a write that reaches them all
}
function keyed<K, R extends Resource<any, any, any>>(make: (key: K) => R, options?: { max?: number }): Keyed<K, R>;
```

```ts
// http.ts:  export const { resource, pages } = bind(api)      torioki; or bindPages(fetchClient())
const CURSOR = {   // once for the app: where its cursor goes
  next: (last: Paged<unknown>, first: Call) =>
    last.meta.nextCursor ? { ...first, body: { ...first.body, cursor: last.meta.nextCursor } } : undefined,
};
export const recentOf = keyed((spaceId: string) =>
  pages<Paged<Page>>(() => ({ url: '/pages/recent', method: 'POST', body: { spaceId, limit: 15 } }), CURSOR),
);
// a component:  const list = recentOf.of(props.spaceId);  list.current?.flatMap((page) => page.items)
// a write:      for (const list of recentOf.values()) list.update((all) => all.map(withoutItem(id)))
// a prefetch:   void recentOf.of(spaceId).load()
```

From `useInfiniteQuery`: `data.pages` is `current`, `hasNextPage` is `hasMore`, `fetchNextPage` is `more`, `isFetchingNextPage` is `loadingMore`, `isLoading` is `current === undefined && loading`, `enabled` is `when`.

## Rules of `pages`

1. **It is a `Resource` whose answer is the pages so far.** Each source value keeps its own list, and so its own number of pages. There is no count beside the answer, which is what the probe paid for: an answer for each count. `staleTime`, `max`, `keepPrevious`, `when`, `groups`, `follow`, `hydrate`, `load`, `begin` and `clear` are those of `Resource`.
2. **A whole request** (a start, a new source value, `refetch`, `invalidate`, focus, `load`) asks for pages 1 to n, one after another. n is the number of pages kept for that source value, 1 with none, and the end with `all`. Each cursor comes from the page that has just come, never from the old list. **Added in the build: what the source gives is copied**, so state that it gives by reference cannot change between two pages. It stops early when `next` gives `undefined`, and after each page when its signal is aborted. The list on screen is replaced once, at the end, so it never mixes new and old pages. A refetch never makes a list longer.
3. **`more()` acts only while `hasMore` is true.** "Old" here and in rule 4 is invalidated, not aged past `staleTime`: that is 0 by default, and every `more()` would be a whole request. With a list that is kept, is not old and has no request running, it asks for page n+1 alone. The page is joined to the answer as it is when the page arrives, not as it was when `more()` was called, so an `update` made meanwhile stays. The list is then as fresh as an answer.
4. **The other way round is the same (after the review):** a whole request that takes the place of a running `more()` asks for n+1 pages, and the promise of `more()` ends with it. An `invalidate()` with no reader leaves the running `more()` alone, and the list that it makes is old. **`more()` on a list that is old, or while a whole request runs,** makes one whole request for n+1 pages, which replaces the one that runs. It never stores old pages and a new page as a fresh answer: that would lose the invalidation.
5. **`more()` twice** joins the request that the first started: one request, and both promises end with it. It does nothing, and gives a resolved promise, on a server, while `when` gives `false`, with an idle source, and with no answer yet.
6. **A source change, a `set()`, or the last reader going, while a request runs:** the request is aborted and its pages are dropped, as in `Resource`. `loadingMore` turns `false` and readers are told, also when nothing else of what they read changes (`keepPrevious` with a new source value that loads). A plain flag beside the resource misses that case, so the bit is part of what `Resource` compares in `#write`.
7. **An error in a whole request,** at any page: `error` is set, nothing of the request is shown, and the list stays old. **An error in `more()`:** `error` is set, the pages stay, `hasMore` stays, and the next `more()` asks for the same page. `current === undefined` says that it was a first load. One `error`, as in `Resource`; `more({ throw: true })` can be added as `load` has it, when a site needs it.
8. **Writes.** `update()` is given all pages and keeps the age. `set()` writes the whole list, is fresh, and drops the request that runs. `begin()` orders late answers. Which page a new item goes into is the app's choice, as it was with `setQueryData`.
9. **Invalidation.** `invalidate()`, a group and `old()` of a client mark the list of every source value old. The one that is shown is asked for again by rule 2, in a microtask (M62). A list that is not shown is asked for when it is read next.
10. **`all: true`:** every request reads to the end and `more()` does nothing. In development a `next` that gives the cursor it was given ends the request with an error, instead of a loop.
11. **A server and hydration.** Nothing is asked for on a server but by `load()`. `dehydrate()` gives every page that is kept, and `hydrate` makes no request until the source changes; `more()` goes on from its last page. On a server and while hydrating, `hasMore` is computed from what `current` shows there (what was seeded, or `initial`) and `loadingMore` is `false`, so the HTML matches.

Limits, for `docs/limits.md`: a refetch costs one request for each page that is shown; there is no window of pages and no page before the first. No site of Docmost outside `ee/` uses either (`maxPages`, `getPreviousPageParam`, `fetchPreviousPage`: no match).

## Rules of `keyed`

1. **The key is plain data**, turned into the same JSON as a source value (`#keyOf`, shared), so `of({ spaceId, pageId })` needs no joined string. A key with no JSON form throws, as a source value does. `make(key)` runs once for a key, untracked.
2. **`of(key)` may run in a render.** The guard of `instanceMeta` (`proxy.ts:1039`) is lifted for `make`, as it is for a module body (`moduleStart`, `guard.ts:37`): a member is module state that is made late. The render commits nothing else (invariant 2): a new member has no reader and asks for nothing until the component subscribes at commit. A render that is thrown away leaves a member that nobody reads, which rule 4 drops.
3. **A component or a hook follows the member through the call.** `keyed()` gives a plain object with own methods, which compiled code wraps (`useStandIn`, `runes.ts:1025`); the wrapped call runs in a computed whose `frozenView` reads the version of the instance that came back (`makeWrapped`, `runes.ts:705`; `proxy.ts:895`). Test K1 proved it before anything else was built, with and without React Compiler. It holds in the file that imports the family, and only for a member that is an instance. A plain object with getters, such as torioki's `query`, is not followed this way, which is why `R` is a `Resource`.
4. **`max` members that nobody uses are kept (default 50), the least recently asked for going first.** A member that is read, or has a request running, is never dropped, so more than `max` can be on screen. Only the members that could be dropped count towards `max`. **Changed in the build: one that was asked for within the last second is in use, too.** A component reads its member at commit, and until then nothing says that it is used: 80 people in a list of 200 comments, with `max` 50, would have lost the first members before the render had ended, and made second ones for the same keys. Otherwise a second member for one key would be made while the first is shown, and a write through `get(key)` would miss the one on screen. A dropped member has nothing to clean up: `follow` ended with its last reader, and a group holds it weakly.
5. **On a server nothing is kept.** `of(key)` makes a member for that call, so a family of a module cannot carry one visitor's answer to the next request. A read shows the fallback there, and the browser asks after hydration. For data from the server, give `hydrate` inside `make`, from where the data of the request is in reach.
6. **Reads at the same time (C-9).** `Promise.all(ids.map((id) => templateOf.of(id).load()))` gives each caller its own answer: each member has its own source and its own request. This is the documented way to ask for one answer for each argument without moving a shared source. Rule 4 keeps it true with more loads than `max`.
7. **Sign-out:** `groups` in `make`, and `group.clear()` reaches every member that is kept.

### What `keyed` does for U-11, and what it does not

U-11: a resource made with `useFactory` cannot follow a prop or a value of a hook, so the app copies the value into `$state` in `$effect.pre`, one render late.

- **Answered for a read whose values come from the render.** `things.of(id)` in a component or a custom hook reads the member of the value of this render: no copy into state and no render in between. A key that was read before shows its kept answer in that render, with `loading` false while it is fresh, and a new key is loading at once. One family can serve a helper that takes any call: `keyed((call: Call) => resource(() => call))`, since the key is plain data. `enabled` from a prop is `on ? things.of(id) : undefined`: `of` is no hook.
- **Not answered: a resource that a component owns.** `useFactory(() => resource(() => derivedOfProp))` still shows the first value, with no request and no warning. That is a fault of its own (deps for `useFactory`, or a warning in development) and no part of this change. A member of a family is shared by its key and outlives the component, which is what a query cache did, and not what `useFactory` is for.
- **Not answered: `keepPrevious` across keys.** While a new key loads, `current` is `initial`, not the answer of the key before. An app that wants the old rows meanwhile keeps them itself.
- **Not answered: options from the render.** What differs between two reads (`staleTime`, a filter) is part of the key, or fixed by the family.

U-12 is not designed here, and nothing of it falls out of this change. Its second half is inherited: a `refetch()` or `invalidate()` of a resource bound to torioki asks torioki, which answers from its own cache while the `staleTime` of the call holds (`src/re-runes/resource.ts:83` passes no word of it; read, not run), and a paged resource would get n pages that way. A drop through torioki is not affected (T2). The fix is one for `resource` and `pages` together, in the binding.

## Three frameworks

- **React:** all of it. `of(key)` in a render is the reason for `keyed` (D-4, D-5, U-11), and the first render of a new key never shows the answer of the key before.
- **Vue and Angular, `pages`:** all of it. Each entry has its own class and `pages`, as it has `Resource` and `resource`, with `hasMore` and `loadingMore` named as reads beside `current`, `loading` and `error` (`vue/src/reactivity.ts:200`, `angular/src/reactivity.ts:185`).
- **Vue and Angular, `keyed`:** the same API, with two differences. A resource made in `setup` or in an injection context is released with that component (`bridgeOwner`), and would be dead in the map; so each entry runs `make` outside any scope. And a module-level resource is never stopped there (`docs/resource.md`, "Lifetime and the frameworks"), so the family cannot tell a member that is read from one that is not: `max` drops only members that were never read, and development warns once when more than `max` have started. Counting readers by scope and `DestroyRef` is a later step. The need is smaller there: a component makes its own resource from its props.

**Two copies of the package:** neither part adds module state. A family and a paged resource keep what they have in the instance. A member from the other copy is still refused by that copy's creation guard, in development, which is the case that the copies warning reports.

**Sizes** (as built: core 40,418 B of a new 42,200, Vue 11,560 of 12,100, Angular 8,815 of 9,250): core is at 38,076 B of 39,000 (`node scripts/size.mjs`, on the `dist` that was there). The seams in `Resource` are about 200 B, `Pages` about 800, `keyed` about 300: the budget is raised on purpose, to what is used plus 5%, with its line in `DESIGN.md`. Vue (628 B left) and Angular (471 B left) grow by about 200 B each. What an app pays is held by a test: an app with `resource` alone has nothing of `pages` or `keyed`.

## Files to change

**re-runes**
- `packages/core/src/resource.ts`: the seams, with plain underscore names (M63): the answer that is kept for the source value of a request, and whether it is old; a request with a launch of its own, whose result is joined on arrival; whether a reader or a request holds the resource; the "more" bit beside `#loading`. `#keyOf` becomes a function that `keyed` shares.
- `packages/core/src/resource-pages.ts` (new): `Pages`, `pages`, `bindPages`, and the makers for Vue and Angular, as `bindWith` is. `packages/core/src/keyed.ts` (new): `keyed` and its maker.
- `packages/core/src/reactivity.ts`, `runes-reactivity.ts` (stand-ins that throw), `packages/react/src/reactivity.ts`: the exports.
- `packages/react/src/transform/names.ts:12` (`MODULE_VALUES`), `eslint.ts:18` (`STATE_FACTORIES`): `pages` and `keyed`. `follow.ts:36` (`BINDS`): `bindPages`. `packages/transform` has no such list (checked).
- `packages/vue/src/reactivity.ts`, `packages/angular/src/reactivity.ts` (and `lifetime()` in `angular/src/internal.ts`): the classes, the two reads, `make` outside a scope.
- `docs/resource.md` (lines 493 and 886 send the reader to TanStack Query for this), `docs/limits.md`, `docs/vue-limits.md`, `docs/angular-limits.md`, `DESIGN.md`, `ROADMAP.md`, `scripts/size.mjs`, a changeset (minor).

**torioki**
- `src/re-runes/resource.ts`: the same client under `bindPages`. One difference: an answer stored anew for the call of one page replaces that page with `update()`. `made.set()` (line 134) would write one page as the whole list, and marking the list old would make two lists over the same calls ask each other without end.
- `src/reactive.ts` (`Bound`, `Bind`, `createBind`, line 1989) and `src/re-runes/{react,vue,angular,index}.ts`: `bind(api).pages`.
- `test/contract.ts`, `docs/re-runes.md`, `docs/limits.md:33`, `docs/coming-from.md`, `docs/versions.md`, the size table of the README, `docs/llms.txt`, the changelog.

**The apps, afterwards:** Docmost drops `keyed.rune.ts`, `keyed.ts` and `followKeys` for the comments. Chartbrew's test of C-9 passes when its `read()` is built on `keyed`. Umami's `useResource` can drop its `$effect.pre` where a family by the call fits.

## Tests to write first

None of the three exports exists, so each fails today. Those marked * also fail in the nearest form that can be written today, for the reason given.

`pages` (core `resource-pages.test.ts`, by a log of the cursors that were asked for):
- P1* `more()` asks for the new page alone, and the list stays on screen. Today: each count is a source value with an answer of its own (the probe).
- P2 Two source values each keep their list; going back shows n pages at once, with no request within `staleTime`.
- P3* `update()` reaches every page, and one made while `more()` runs is still there when the page has come. `set()` drops that `more()`.
- P4 `invalidate()` asks for pages 1 to n in order, each with the cursor of the new page before it; readers see one change; the list is shorter when `next` ends early.
- P5 Page 2 of a refetch fails: `error`, the old list, still old. `more()` fails: the pages stay, and the next `more()` asks for the same cursor.
- P6 `more()` twice is one request. With `hasMore` false, `when` false, or on a server, it is none.
- P7 A new source value while `more()` runs: aborted, the page joins no list, and with `keepPrevious` a reader of `loadingMore` runs again.
- P8 `more()` just after `invalidate()` is one request for n+1 pages, and no old page is kept as fresh.
- P9 `all: true` reads to the end at the start and after `invalidate()`; a `next` that repeats its cursor gives an error.
- P10 `load()` and `dehydrate()` on a server, `hydrate` in the browser: no request, the same `hasMore` in both, and `more()` goes on.
- P11 The last reader leaves while `more()` runs: aborted, no request after it, `loadingMore` false for the next reader.
- P12 `bindPages(client)`: one `send` for each page, `next` is given the first call, `old()` asks again in order, and a call that is not plain data throws.
- P13 In Vue and in Angular a template that reads `hasMore` and `loadingMore` updates.
- P14 A bundle with `resource` alone has nothing of `Pages` or `keyed` (`packages/react/test/side-effects.test.ts`).

`keyed` (core `keyed.test.ts`, React `runes/keyed.test.tsx`):
- K1* A component that reads `family.of(props.id).current` renders when the answer comes, with and without React Compiler, with one request under StrictMode and no "does not follow" warning. Today: "creates state and was called while a component was rendering" (D-5).
- K2* Two components with different keys at once each show their own; the same key is one request. Today: one source, one of them empty (D-4).
- K3* A hook `useThing(id)` that reads `things.of(id)`, rendered with `a`, then `b`, then `a`: two requests; the render with `b` shows nothing of `a`; the last render shows the answer of `a` at once, with `loading` false; the request of a key that is left is aborted. Today, with `useFactory` and a `$derived` of the argument: one request, for `a` (U-11).
- K4 A new kind in the hostile matrix: a member of a family, read by a prop.
- K5* `Promise.all([family.of('first').load(), family.of('second').load()])` gives two answers, also with more loads than `max`. Today: the last answer twice (C-9).
- K6 `max`: a member that nobody reads goes, and is collected (`--expose-gc`); one that is read or has a request stays; `get(key)` makes none.
- K7 A render that is thrown away leaves a member that asked for nothing (`concurrency.test.tsx`).
- K8 On a server two calls of `of(key)` give two members, and a `load()` of one request shows nothing in the next. Hydration shows the fallback, then asks.
- K9 Vue and Angular: a member first asked for inside a component still updates after that component is gone.
- K10 `of({ a: 1, b: 2 })` and `of({ b: 2, a: 1 })` are one member; a key with no JSON form throws.
- K11 ESLint: `family.of(id)` in a render is not reported; `keyed(` and `pages(` in a render are.

torioki (`test/contract.ts` and its files for re-runes):
- T1 `bind(api).pages` with a `POST` and the cursor in the body: each page is kept under its own key, and `more()` asks for one.
- T2 A write that drops a tag of page 2 alone: every page that is shown is asked for again, in order, once.
- T3 A drop while nobody read: asked for again at the next read.
- T4 An answer stored anew for one page replaces that page with no request; two lists over the same calls do not ask each other.
- T5 `keyed` with `pages`: loads at the same time each give their own answer.
- T6 On a server with a client shared between visitors, a paged resource shows nothing that it kept.

## Questions for the owner

1. **Exports of their own, or `resource.pages` and `resource.keyed`?** Recommended: exports of their own (`pages`, `bindPages`, `keyed`, and `bind(api).pages` in torioki). The property form puts paging into every app that has a resource.
2. **`next` gives the next call, or the source takes a cursor?** Recommended: `next` gives the next call, and an app keeps one constant for where its cursor goes. The sites are as short, and no page can be asked for with state that changed after the first.
3. **`keyed` in Vue and Angular now, with the limit above, or React only until readers are counted there?** Recommended: now, in all three entries. A shared rune file needs one set of names, and the limit is the one that a module-level resource already has there.
4. **torioki's peer range.** `bind(api).pages` imports `bindPages`, so `@re-runes/*` has to be `>=0.20.0`, which breaks an app on 0.17 to 0.19. Recommended: raise it in a minor version of torioki, with a line that begins with **Changed:**.
5. **`all` in the first version?** Recommended: yes. It is two lines, and it moves the comments of Docmost off `followKeys`.
