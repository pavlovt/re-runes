# Report: three apps ported to re-runes and torioki

Written 2027-01-01. The plan is `notes/PLAN-migrations.md`; this is its steps R2 and R3.

The apps are Umami (Next 16, zustand, TanStack Query), Chartbrew (Vite, JavaScript, Redux Toolkit) and Docmost
(Vite, jotai, TanStack Query). The ports began on `@re-runes/*` 0.19.0 and `torioki` 0.31.1 from npm and ended on
local builds of re-runes 0.20.1 and torioki 0.31.1 with the fixes below.

Ids: `U-n` Umami, `C-n` Chartbrew, `D-n` Docmost, as in the `MIGRATION-FINDINGS.md` of each fork. A finding that
two apps met is listed once, with both ids. The severity is this report's judgment, not the findings files':

- **high:** a wrong or missing result on screen or for a caller, or a build that fails, with no error that names
  the cause;
- **medium:** wrong for a moment, a wasted request, a broken test setup, or a large cost in time;
- **low:** a message, a warning, or a rare case.

## The short answer

- **All three apps run on the two libraries,** with their own tests and the smoke flows passing. Umami and
  Chartbrew have no old state or data library left in their `package.json`. Docmost keeps a part on TanStack Query behind a bridge
  (section 3).
- **The ports found 34 library bugs that are now fixed:** 19 in re-runes and 15 in torioki, counting a bug that
  two apps met once (one of the 19 was brought by an earlier fix and never released; four of the 15 are fixes of
  the docs). Eight of the re-runes ones and six of the torioki ones are high. All fixes are committed.
  **Only one is released** (C-12, in re-runes 0.20.1). The forks run on local tarballs until a release.
- **Two features were built on the way,** because the ports could not go on without them: `keyed` (a resource for
  each key) and `pages` (a list that grows). Both are in re-runes 0.20.0; torioki's half of `pages` is not released.
- **What stood in the way most** was not state but the cache rules that TanStack Query has and torioki lacks: a
  refetch when the network returns, a request that waits while offline, a request that outlives its reader, and a
  keep time counted from the last reader. Umami and Docmost each wrote their own code for these.
- **Cost in size and speed is small** in Chartbrew and Docmost (about 1% of the bundle, the same first screen,
  1 to 4 MB more heap). Umami's client grew by 17%, which was not broken down (section 5).

## 1. Bugs fixed

Each line: the ids, what was wrong, and the commit. "Part" means a rest is open and is in section 2.

### re-runes

Commits in this repository. Pending changesets: `bugs-from-the-ports`, `families-and-constants`,
`calls-made-again`, `is-old`, `write-in-a-transition`. The tests are in `packages/core/test/ports.test.ts`,
`packages/react/test/react/runes/ports.test.tsx` and `packages/react/test/transform/ports.test.ts`.

**High**

| Ids | App | What was wrong | Commit |
| :--- | :--- | :--- | :--- |
| U-6 | Umami | In a file that reaches a rune file, imported constants were rewritten as possible state. React Compiler then refused a `case`, a computed key, a default in a destructuring and a `useMemo`: the build failed, and the dev server answered 500. | 1e6eb83 |
| U-21, D-41 | Umami, Docmost | A `keyed` family held in an object or a list, or given by a function, never loaded: `loading` for ever, no error. | 1e6eb83 |
| D-11 | Docmost | A hook with an optional parameter before one with a default was compiled to invalid TypeScript, and the file did not load. | 3371b8c |
| D-44 (part) | Docmost | A write to state from a timer that a transition's render started made React start the transition over, until it forced it at about 5 s. A page visited again took 5.5 s. | 766bc0d |
| C-12 | Chartbrew | A `load()` that `clear()` cut off resolved with `undefined`, also with `{ throw: true }`, and could take an answer asked for after the `clear()`. | 2ec19a4 (released, 0.20.1) |
| C-13 | Chartbrew | A `load()` whose last reader left resolved with `undefined` or `initial`, which looks like an empty list from the server. | 3371b8c |
| D-39 | Docmost | `invalidate()` did nothing to a request that ran for no reader: the answer from before the write was kept as fresh. | 3371b8c |
| D-57, U-35 | Docmost, Umami | Brought by 1e6eb83 and never released: an imported object with methods was replaced after a render that called it fewer times, so `useQuery` of torioki started anew (a blank frame, a second request). | bb80872 |

**Medium**

| Ids | App | What was wrong | Commit |
| :--- | :--- | :--- | :--- |
| U-7, D-15 | Umami, Docmost | Every imported object was asked for a symbol key. Vitest's stand-in for a CSS module or a mocked module refuses one, so the render threw in tests. | 1e6eb83 |
| U-22 | Umami | An answer dropped while nothing read it was `loading: false` in the first render, then `true`. A client may now give `isOld(call, at)`. Needs torioki's half. | 8f863e4 |
| D-63 | Docmost | With React Compiler under StrictMode, a component whose key changed stayed loading (development only). | d4c4b96 |
| C-24 | Chartbrew | `load()` sent nothing when it moved the source back to an answer that was kept and fresh. | 3371b8c |
| D-16 | Docmost | `persisted` lost a value that was set again after `localStorage.clear()` in the same page. | 3371b8c |
| C-15 (part) | Chartbrew | A render went through all of a large `$state.raw` list behind a function, each time: 28 ms for 10,000 rows. Fixed for a list that did not change. | 1e6eb83 |

**Low**

| Ids | App | What was wrong | Commit |
| :--- | :--- | :--- | :--- |
| D-52 | Docmost | A reader that came during a `load()` after a drop sent a second request. | 1e6eb83 |
| D-62 | Docmost | More keys than `max` in a first render slower than a second: some were asked for twice. | d4c4b96 |
| C-8 | Chartbrew | A false development warning, "does not follow that state", for state that only a resource's source reads. | 3371b8c |
| D-20 (part) | Docmost | A compiled component read every name it imports on each render, which throws for a module that a test mocks in part. About 100 tests failed; 4 still do. | 1e6eb83 |
| D-19 (part) | Docmost | An imported object of plain values was passed on as a copy. Left alone now; one with a method is not. | 1e6eb83 |

**Settled without a change of behaviour:** D-61 (a rollback of `begin()` does not count `update()` as a newer
write: kept, with the reason in `DESIGN.md`, d4c4b96), D-55 and D-56 (now in `docs/limits.md`, 697e587), C-11
(a nested object is copied at its first read: kept, documented, with a test).

### torioki

All under "Unreleased" in torioki's `CHANGELOG.md`. Commits 9e619b1 (most), ffef5fd, 7348aff, 0620d98 (docs),
25b8e07 (`pages`, peers), 890d1ea (D-68).

**High**

| Ids | App | What was wrong | Commit |
| :--- | :--- | :--- | :--- |
| U-13, U-26, C-5, D-7 | all three | `run()` of an action never rejects, and `error` is of the newest run, so the failure of an earlier run at the same time was lost: a failed write looked like a success. Now `run(input, { throw: true })`. | 9e619b1 |
| D-29, U-12 (part), C-4 (part) | Docmost, Umami, Chartbrew | `refetch()` and `invalidate()` of a bound resource or list were answered from the cache within the `staleTime`: a refresh did nothing. | 9e619b1 |
| D-2, D-58 | Docmost | `api.set` did not reach an answer that a bound resource keeps and does not show, or one that nothing reads: the next reader began with the answer from before. | 9e619b1, 7348aff |
| D-30 (part) | Docmost | What `set()` or `update()` wrote into a bound resource was replaced by an older answer of the cache when the call was read again. | 9e619b1 |
| D-68 | Docmost | `api.set` and then a drop of the same call: `useQuery` showed the answer from before until the server answered. | 890d1ea |
| D-59 | Docmost | `api.set` while a resource asked for the same call was undone by the answer on its way. | 7348aff |

**Medium**

| Ids | App | What was wrong | Commit |
| :--- | :--- | :--- | :--- |
| U-28 | Umami | Several queries of one address with a `refetchInterval` sent two requests at each tick. | 9e619b1 |
| U-22 | Umami | torioki's half of `isOld`: a dropped answer is `loading` from the first render, and only what was dropped is asked for again. | 9e619b1 |
| D-1 | Docmost | `error.data` was a `Blob` when the call asked for a blob, so the server's message was lost. | 9e619b1 |
| C-25 | Chartbrew | `timeout`, and a query with a `signal`, needed `AbortSignal.any`: no call was sent in Safari before 17.4, Chrome before 116, Firefox before 124. | 9e619b1 |
| D-60 | Docmost | After `set()` or `update()` the next reader asked the server, also when the cache had the same answer. | 7348aff |

**Low**

| Ids | App | What was wrong | Commit |
| :--- | :--- | :--- | :--- |
| U-4 | Umami | A path as `baseURL` outside a browser failed with a bare `Invalid URL`. | 9e619b1 |
| U-1 (side) | Umami | A function as `baseURL` was taken, and its source text went into the path. It is refused now. | ffef5fd |
| U-25 | Umami | The peer range did not match the re-runes builds beside it. It is `>=0.20.0`. | 25b8e07 |
| U-23, U-30, C-21, D-3 | all three | Docs: what an answer depends on belongs in the call; a credential of the client's own `headers` is not in the key; the format of `tags` in an event. The behaviour is the same. | 0620d98, 9e619b1 |

## 2. Still open

### Bugs and rests of fixes

| Ids | Library | What | State |
| :--- | :--- | :--- | :--- |
| D-44 (rest) | re-runes | A write from the render of content that suspended outside a transition still makes React render it again and again (more than 20 times in the test). | A limit in `docs/limits.md`. |
| C-15 (rest) | re-runes | An object (not a list) that a function gives to a render is still walked on each render. Chartbrew keeps its data frozen for this. | Open. |
| D-19 (rest) | re-runes | An imported constant with a method is a copy with bound methods in a compiled component. | Open. |
| D-20 (rest), D-21 | re-runes | No option to leave a folder out of the compiler. The compiler looks at every file: one test went from 3.0 to 10.9 s, the suite from about 110 to about 300 s. | Open. |
| C-22 | re-runes | An edit of a rune file in the Vite dev server empties its state, and the page stays. | Open. |
| D-38 | re-runes | `load()` aborts the request that runs and asks again: two `load()` at once are two requests. | Open. |
| D-36 | re-runes | `keyed(make, { max: 0 })` is taken as 1 and says nothing. | Open. |
| C-3 | re-runes | `loading` stays `true` after `load()` of a resource that nothing follows (`staleTime` 0). Maybe intended. | Open. |
| U-5 | re-runes | A read by a computed key, and `ReactiveMap.get`, follow the whole object: every reader renders for any key. | Open, a `test.fails` in Umami. |
| U-8 (part) | re-runes | `persisted` writes after the turn, and not at all for an equal value. | Open. |
| D-31 | re-runes | A failed `more()` and a failed refetch of a list look the same. | Open. |
| Umami B5 | re-runes | With React Compiler on Turbopack, a production stack in a component points at wrong lines. `docs/limits.md` says lines stay. | Open. |
| U-14, U-15, C-7 | torioki | The drop that a write makes by itself races with the app's next step: a `DELETE` asks again for what it deleted, a tag drop after a `POST` aborts and repeats the request, a `set()` after a write aborts it. All three apps send `invalidates: false`. | Open. |
| C-10 | torioki | `set()` while a list loads drops the load. | Open. |
| C-19 | torioki | An empty body is `undefined`, also with `responseType: "json"`, and replaces the `initial` of a resource. | Open. |
| D-65 | torioki | Without `crypto.subtle` no `POST` is kept, and `cache.key` is not asked before the hash. | Open; Docmost supplies a SHA-256. |
| D-64, U-33 | torioki | The keep time counts from when an answer was stored, so `api.peek` gives nothing for an answer that has been on screen for 5 minutes. | Open, by design today. |
| U-31 | torioki | `useQuery`: `loading` is `true` in the first render of a fresh answer; with `keepPrevious` there is a render with nothing; the answer before stays beside the error of the next address. | Open. |
| U-12 (rest) | torioki | A bound `resource` has no `refetchInterval`. | Open. |
| D-30 (rest) | torioki | A write through `family.values()` does not reach a member that the family gave up before. | Documented. |
| D-26 | torioki | `retry` of a `POST` that is a read does nothing without `methods: ["POST"]`, silently. | Open. |
| D-66 (rest) | torioki | `useQuery` has no `clear`: what is on screen stays after a reset. | Open. |
| U-1, U-2, U-3 | torioki | One `baseURL`; `cache: 'no-cache'` of the client voids every `staleTime`; the query string cannot be written the app's way. | Open. |
| C-2, C-6 | both | A Node test cannot say that it is a browser: re-runes looks for `document`, torioki for `window`, and torioki warns. | Open. |

### Not of the libraries

U-16, U-29 and U-34 are faults of React Compiler's output or of code that it cannot see through; none shows in
Vitest, which does not run the compiler. The mistakes of the ports themselves (C-14, C-16 to C-18, C-20, C-23,
D-35, D-45, D-50, D-51, D-66, D-67, D-69 to D-73) are fixed in the forks and are not listed here.

## 3. What could not be replaced

"Done" is what the port did in its place. "Change" is what would make the plain port possible.

| Ids | App | What, and why | Done | Change |
| :--- | :--- | :--- | :--- | :--- |
| U-11, D-4, D-23 | Umami, Docmost | A bound resource of a component cannot follow a prop or a hook argument: `useFactory` runs once, and a hook cannot give its caller a `key`. | Docmost reads by key with `keyed`. Umami's one helper, under every data hook, is `useQuery` of `torioki/react`, not a bound resource. | `useFactory(create, [deps])`, or a hook of the binding that takes the call as a value of the render. |
| U-27, D-46 | Umami, Docmost | `refetchOnFocus` covers the focus and the return of the network together. Both apps had the first off and the second on. | Listeners of the app (in Docmost for 57 of 63 reads). | `refetchOnReconnect`, apart. |
| D-37, D-49, U-27 | Docmost, Umami | A read or a write that starts offline fails at once, where TanStack Query waited and sent it later. Writes of one thing are not kept in order. | Docmost left the two writes that save while the user types on TanStack Query. Umami holds requests in its own `fetch`. | `offline: "wait"` and `order: key` for a call or an action. |
| U-32, D-48 | Umami, Docmost | A request is aborted when its last reader leaves, and its answer is lost: a page left early and opened again asks twice. | Nothing (two `test.fails` in Umami). | An option to let a request end. |
| U-33, D-64 | Umami, Docmost | The keep time counts from storing, not from the last reader, and an equal answer is a new object for a later component. | Umami keeps a second, small cache above torioki's. Docmost drops the key where `peek` gives nothing. | Count from the last reader, or never let go of what is shown. |
| U-19 | Umami | No "ask again at every focus, also when fresh" (`refetchOnWindowFocus: 'always'`), and no `refetchOnMount`. | A listener of the hook. | Those two options. |
| U-17, D-27 | Umami, Docmost | An `action` has no `reset()`, no options for one call and no `variables`. | A helper (`useWrite`) in each app. | `reset()`; the rest can stay in the app. |
| U-8, D-17 | Umami, Docmost | `persisted` always follows other tabs. Both apps kept a setting for each tab until a reload. | Umami reads the storage by hand. Docmost took the change of behaviour, still to be decided. | `persisted(key, initial, { tabs: false })`. |
| D-13 | Docmost | `persisted` takes `'local'` or `'session'`, not a storage of the app's own (a cookie). | A class of 20 lines. | `storage` may be an object with `getItem`, `setItem`, `removeItem`. |
| U-20, D-6 | Umami, Docmost | A bound resource is one call. A read made of several calls needs a fetcher of its own, which does not hear a write. | Umami: one resource for each call. Docmost: `followKeys`, its own code that listens to the client. | A fetcher that names the tags it depends on. |
| D-25, D-54 | Docmost | Nothing writes "every answer below this key": a family gives its members without their keys, and one key cannot be removed. | One family for each type with `values()`; some lists keep a fetcher of their own. | `keys()` or entries, `delete(key)`, "mark old without asking". |
| D-32 | Docmost | `keepPrevious` does not reach from one key of a family to another (three searches). | `useKeptList`, 10 lines. | `keepPrevious` across `of(a)` to `of(b)`, or `usePages(api, source, options)`. |
| D-36 | Docmost | A family has no `gcTime: 0`: four lists should start at their first page at each opening. | `max: 1` and a `staleTime` of 0. | `max: 0`, or a time to keep. |
| D-26 | Docmost | A retry after a check of the answer that throws, and "any failure but a 404". | One read left on TanStack Query. | `retry` as a function of the error or the answer. |
| D-53, U-5 | Docmost, Umami | No selector: a hook that needs a part of a shared record renders for every change of it. | Left. | A derived part with a selector; families of plain state. |
| D-65 | Docmost | Every read of this API is a `POST`, and a `POST` is kept only where SHA-256 exists. | The app supplies `crypto.subtle.digest`. | A hash of torioki's own, or `cache.key` asked first. |
| D-8 | Docmost | The default rule for what a write drops does not fit `POST /thing/verb`. | `invalidates: false` on the client; each write names its keys. | Docs only: say it for APIs of this shape. |
| C-1 | Chartbrew | A rune file cannot run under `node --test`: no Node loader and no synchronous transform. | An 80-line `vm` loader, without source maps. | `@re-runes/react/node`, or a public `transform(code, filename)` that is synchronous. |
| C-9 | Chartbrew | Reads of one resource at the same time all give the last answer. | A write helper around `api.get`. | None: `keyed` does it. The app's helper was the smaller code. |
| U-10 | Umami | Nothing takes a half-made change back, as `produce` of immer did. | Left; the path cannot be reached by a user. | A `transaction(fn)` that restores on a throw. |

**What is left on the old libraries.** Umami and Chartbrew: nothing. Docmost, as counted on 2026-12-31 in the
code of the public branch: 3 jotai atoms (of 53) in a compatibility layer, 33 query calls (of 104), 13 mutations
(of 55), 108 `queryClient` calls (of 217), no infinite list (of 21). A bridge (`query-bridge.ts`) carries drops
between the two caches. Later steps moved more; the count was not made again.

## 4. Suggested features, ranked

By how many places needed it and how much code the apps wrote without it. `keyed`, `pages`,
`run(input, { throw: true })` and `isOld` are already built.

1. **`refetchOnReconnect` apart from `refetchOnFocus`, and a call that waits while offline** (torioki and the
   resource of re-runes; U-27, D-46, D-37, D-49). Two apps; in Docmost nearly every read. Without it a laptop that
   wakes up shows old lists, and a text saved while offline is lost.
2. **A request that may outlive its last reader, and a keep time from the last reader** (torioki; U-32, U-33,
   D-48, D-64). Two apps. It made Umami write a second cache, which then needed its own fixes.
3. **A read that follows the values of a render** (re-runes `useFactory` with deps, or `usePages` beside
   `useQuery` in `torioki/react`; U-11, D-4, D-10, D-32). This is most reads of an app that comes from TanStack
   Query. `keyed` covers it for shared answers; `keepPrevious` across keys is the missing part.
4. **Writes that patch without a race:** an option of a write to patch a resource before its drop runs, a `set`
   that leaves a running load alone, and `reset()` of an action (C-7, C-10, U-14, U-15, U-17). All three apps
   turned the default drop off.
5. **`persisted`: `tabs: false`, a storage object, and a way to write now** (U-8, D-13, D-17). Two apps; one gave
   up `persisted` for its main store.
6. **More on a `keyed` family:** `keys()`, `delete(key)`, `max: 0` or a time to keep, and a selector or families
   of plain state (D-25, D-36, D-53, D-54, U-5).
7. **Tools:** a Node loader or a synchronous transform, one documented test switch for both libraries, an
   `exclude` option and a cache of what the compiler learned about a file, and rune state kept (or the page
   reloaded) on a hot update (C-1, C-2, C-6, C-22, D-20, D-21).
8. **Small ones of `resource`:** `ensure()` (what is fresh, else the request that runs, else a new one; D-38),
   `refetchInterval` on a bound resource (U-12), `refetch()` that gives the answer (C-4), a flag for a failed
   `more()` (D-31), a field that says "this is the answer of the source before" (U-18).
9. **Small ones of torioki:** a base by the call (U-1), the browser's cache mode apart from torioki's (U-2), a
   query serializer (U-3), an empty body refused under `responseType: "json"` (C-19), a hash without
   `crypto.subtle` (D-65), a fetcher that hears drops by tag (D-6, U-20).
10. **Docs:** a page on publishing a library built with the plugin, with the peer range of compiled output
    (U-24); which rules of `eslint-plugin-react-hooks` runes trip (D-10); the cost of deep state beside
    `$state.raw`, with numbers (D-12, C-14); `===` with a value put into deep state (D-14).

## 5. What was measured, and what was not verified

### Measured

Before is the upstream branch, after is the port. One machine with other work running on it; the forks' baseline
files say to take differences in time under about 10% as noise. Most numbers are from 2026-12-31, on the builds
before the last fixes.

| | Umami | Chartbrew | Docmost |
| :--- | :--- | :--- | :--- |
| Client JS, before | 5,110 KB (1,553 KB gzip) | 52.16 MB (15.63 MB gzip), 5.70 MB linked from `index.html` | 13.18 MB (4.45 MB gzip) |
| Client JS, after | 5,975 KB (1,922 KB gzip), +17% | 52.23 MB (15.67 MB gzip), 5.77 MB linked, +1.2% of the linked | 13.31 MB (4.48 MB gzip), +1.0% |
| First screen, median | 813 to 818 ms | 1,053 to 1,048 ms | 537 to 518 ms noted in the page, 12 loads each in turns |
| Heap at start | 24.5 to 25.7 MB | 19.6 to 21.0 MB | 21.9 to 23.5 MB |
| Heap after 200 navigations | 30.5 to 32.1 MB | 23.7 to 25.8 MB | 34.1 to 37.5 MB |
| Longer run | flat at 31 to 33 MB over 1,200 navigations | 27.5 MB after 600, no longer growing | 36 to 42 MB over 2,000 (upstream 32 to 37), both creep by about 5 MB |
| App's tests | 1,559 to 1,750 pass, 5 expected failures | 183 to 271 pass | 4,148 to 4,302 tests |
| Time of the tests | 91 to 197 s | not noted | about 110 to about 300 s |
| Smoke flows | 18 of 18 | 40 of 40 | 19 of 19 |
| Source lines | 117,966 to 118,104 | `client/src` without tests: 3,877 added, 13,116 removed | not counted |

- **Umami's size** grew by 865 KB, and the JS of one page from 3,290 to 3,550 KB. The port also switched React
  Compiler on; how much of the growth is its output and how much the libraries was not broken down. Docmost's
  bundle holds both pairs of libraries, old and new.
- **Docmost's page visits** (75 of each in turns, median): first visit 114 ms (upstream 128), visited again 87 ms
  (upstream 73).
- **Large data:** a tree of 5,000 nodes in deep `$state` against `$state.raw`: first render 91 against 7 ms, 100
  finds 806 against 38 ms (D-12). 10,000 rows in deep state mounted in 208 ms against 23 ms with Redux, and in
  15 ms as frozen `$state.raw` (C-14). A tree of 10,000 pages with one renamed: 10 commits and 450 rows rendered,
  as upstream.
- **Random runs in Chartbrew:** the Redux slices and the rune files were given the same random programs (over
  18,000 calls for `project` and `dataset`) and gave the same requests, answers and state, but for one case with
  the same chart twice in a list.
- **Attacks that held** (StrictMode, transitions, Suspense, answers out of order, ten readers of one request, a
  session that ends, another user in the same tab, hot edits, source maps under Vite): listed at the end of each
  findings file. No leak was found in any app.
- **Guesses of the plan that came true:** X1 and X2 (a `POST` API needs its own drop rule, and SHA-256), X3 (no
  growing list: built), X4 (D-2, D-30, D-58 to D-60), X6 (families: built as `keyed`), X11 (U-6), X14 (C-1).
  **That held:** X9, X10, X12 (it builds; U-24 is about the docs), X13 (the ESLint rules report in `.jsx` under
  oxlint), X15 (ECharts, `cloneDeep` and frozen data gave no finding). **In between:** X8 (stored values were
  read as they are and hydrated with no warning, but U-8 kept `persisted` out of the main store). X5, X7, X16
  and X17 have no line of their own in the findings files.

### Not verified

- **D-63 in Docmost:** its probe imitates React Compiler with a `useMemo` that leaves the family out of the
  dependencies, and it still fails, as `docs/limits.md` says it will. The fix is tested in re-runes with the compiler
  itself; Docmost did not retry with it.

- **For this report** the re-runes fixes were checked against the commits and by running the port tests of
  `packages/core` and `packages/react` (196 pass, 1 skipped). The torioki fixes were checked against its commits,
  changelog and source, and **its tests were not run** by the report; they passed when D-68 was committed (2,024, 3 skipped).
- **R2 as planned** (each finding run again on released versions) was not possible: the fixes are not released.
  The forks ran each finding again on the local builds of 2027-01-01, and the "still there" lines above come from
  those runs. No joined `notes/MIGRATION-FINDINGS.md` was written.
- **Not run again after the last builds:** the size, time and heap tables (Docmost's 2,000 navigations are from
  2027-01-01); Umami's smoke flows for its table; `keyed` in Chartbrew after C-12; U-6 for a default in a
  destructuring in Umami (the changeset says it is fixed).
- **No test can show it:** C-8 and C-23 (Chartbrew's client has no DOM test runner); U-16, U-29, U-34 (only a
  browser runs React Compiler's output). The test of C-15 looks at a first render and does not check its fix.
- **Read, not tried:** D-17 in two tabs; U-25 by an install; part 3 of the cause of D-44; whether Docmost's heap
  creep ends after 2,000 navigations; a few reads made twice after hot edits in Docmost, not compared with upstream.
- **Not done:** Chartbrew's server tests with a database, and nothing on Linux or a second machine; the two class
  components of Chartbrew (X16) have no finding, and this report did not check how they were ported; the rename
  of torioki to getby (R3a), so every name here is the old one.
