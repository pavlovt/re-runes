# @re-runes/transform

## 0.22.0

No changes in this release.

## 0.21.0

No changes in this release.

## 0.20.1

No changes in this release.

## 0.20.0

No changes in this release.

## 0.19.0

No changes in this release.

## 0.18.0

No changes in this release.

## 0.17.2

### Patch Changes

- e7581aa: Angular and Vue: `typeof n` of a rune variable is the type of its value in every place of a type. In a variable annotation, a parameter, a return type and a `declare` it was the type of the handle, which failed the type check of an Angular build (`const a: typeof n = 1` after `let n = $state(0)`).

## 0.17.1

No changes in this release.

## 0.17.0

No changes in this release.

## 0.16.0

No changes in this release.

## 0.15.0

### Patch Changes

- 3cd1eb6: Angular: `ng add` can be run a second time, reads an `angular.json` with a byte order mark, and gives the dev server of a project whose `browser` build was migrated before the webpack builder. A `.d.mts` or `.d.cts` file is left as it is, like a `.d.ts`. The mistake of a file that was deleted no longer fails the builds after it. The compiler makes a source map only when one is read.
- f3e4b73: Update `magic-string` to 1.x.

## 0.14.0

### Minor Changes

- 179d3b5: The request guard on the server refuses more, from the audit of 0.13.0 (SEC-1, SEC-2).
  
  - State that a module body makes is now module state, whenever the body first runs. Before, a `.rune` module (React) or a lazy route (Angular) that was first evaluated while a request rendered made state that was not guarded: a later write in a render was allowed, and could show one user's data to another. `moduleStart` and `moduleEnd` mark the body, and `created()` counts what is made between them as shared. Breaking for code that wrote to such state during a render and was not refused.
  - Angular: the compiled output of every file that has a rune, or that imports `@re-runes/angular/reactivity`, now calls `moduleStart()` and `moduleEnd()` (from `@re-runes/angular/internal`). They have no effect in a browser build. A top-level `await` and a `for await` in such a file are supported: `moduleResume(await moduleWait(x))` (which also resumes the body when `x` rejects and the body catches it), so that the time spent waiting is not module code. The same for `.rune` files of React. Not covered: state made after an `await` inside an async function that the body calls (the waiting time is not module time): make it in the body. An `await` in a computed method key and `await using` in a top-level file are compile errors.
  - Angular: the mark of a request ends with the request. `provideRunesServer()` clears it when the injector of the request is destroyed, so a write to module state in a route handler or a later task, once the platform is destroyed, is allowed again.
  - `moduleStart` and `moduleEnd` take and return a value, and are safe to call from code that was compiled before, with no argument. `moduleWait` and `moduleResume` are new. A body that throws never reaches its end: the depth is set back to 0 by a microtask, so the code that runs after it in the same job counts as module code until then.
  - Module init code may write to start-up state: inside a module body the render check does not hold for writes (module init runs once per process). This is where the guard refuses less: a write is also allowed in the window after a body that throws, until the microtask that resets the depth.
  - `@re-runes/transform`: `Target.moduleMarkers` (default false) emits the markers for a whole file (never for a `script` of another file or a `component`).
- 0fdb38a: A class field `$state` or `$state.raw` that reads a constructor parameter property is now a compile error, with a code frame. `count = $state(this.svc.start)` with `constructor(private svc: Svc) {}` is refused because whether it works depends on unrelated plain fields and on `useDefineForClassFields`. With `false` and no other field that has a value, it throws a TypeError when the class is made. With `true`, the Angular build fails with TS2729. With `false` and another field that has a value (`title = 'x'`), it happened to work, and now it is refused too. To fix it, use `inject()` (Angular), or set the field in the constructor body: `this.count = $state(this.svc.start)`. A `$derived` and a function that read it are not affected, as they run later.

### Patch Changes

- b285745: Fixes for the compiler of Vue and Angular, from the audit of 0.13.0 (TR-1 to TR-9). What builds now, and what did not:
  
  - Code without semicolons builds. A class field that holds a rune, and a `super()` in a class that Vue marks, used to give output that did not parse.
  - `$inspect(a).with(fn)` keeps `fn` where it is, so a function that reads a rune or calls `$state.snapshot` compiles right. `$inspect(a,).with(fn)` and `$inspect().with(fn)` work. `$inspect(a).with` that is not called is an error. Before, they gave broken code.
  - A decorator that reads a rune, such as `@Dec(tag) count = $state(0)`, compiles right. A type such as `typeof b` in `$state(0) as typeof b` points at the value of `b`.
  - In Vue, `$$markRaw(this)` comes after every `super(...)` of the constructor, also one in an `if` or in an expression. It used to come before `super`, which throws.
  - `$derived(a + b)!` and `$state(c ? a : b) as Foo` keep their meaning: the argument is put in parentheses when a type wrapper is moved.
  - In `<script setup>`, a `let d = $derived(...)` is writable, as a `let` that holds `$state` is, so a template can assign to it.
  - A private derived field that the class assigns (`this.#d = 5`) is writable. `this.d = $state.snapshot(x)` no longer hides the write. A write in a nested class or in a function with its own `this` is not counted. A write by destructuring or in a `for` loop head is.
  - Angular: `override`, `private` and `protected` stay on the generated accessors, so `noImplicitOverride` passes and a private field stays private. A field that only the constructor sets keeps its type. `x?: number = $state()` and `x!: number = $state(0)` type-check. A field that holds a rune twice (a field and the constructor) is an error that says so.
  - `items.map($state.snapshot)` works. Any other rune that is not called (`const s = $state`, `$state?.(0)`) is an error, where it used to fail only when it ran. `import def, { $state } from '@re-runes/vue'` keeps `def`. A shebang and `'use client'` stay first in the file. A newline in the file name of `$inspect.trace()` is escaped.
  
  Not changed: a field marked `readonly` still gets a setter (the keyword cannot go on an accessor). Assigning to a `const` that holds `$state` is left to TypeScript.
- 04f4351: Devtools: a time-travel message with `__proto__` or inherited keys no longer writes them into the state. ESLint: an import from a module named `toString` no longer crashes the rule. Compiler: a spread argument to a rune, such as `$state(...a)`, is a clear error with a code frame and not a Babel TypeError.

## 0.13.0

### Patch Changes

- df0e3c6: Vue and Angular: `typeof n` in a type is the type of the value, not of its handle. For a `let n = $state(0)` that is assigned somewhere, `type N = typeof n` is now `typeof n.value` in the output, so `const m: N = 3` type-checks. `typeof n.a` becomes `typeof n.value.a`.

## 0.12.0

No changes in this release.

## 0.11.4

_This version was never published to npm. Its changes are in 0.12.0._

No changes in this release.

## 0.11.3

No changes in this release.

## 0.11.2

### Patch Changes

- Vue and Angular: the compiler no longer loses or miscompiles these.
  
  - A decorator on a rune field (`@Input() value = $state(0)`) was dropped. It now goes on the getter that the field becomes.
  - `$state` or `$derived` in a constructor that is not a plain `this.name = …` (`this['x'] = $state(0)`, `this.x ??= $state(0)`) was left as it was, with its import removed. It is now a compile error.
  - A private rune field read through an optional chain (`other?.#x`) gave the handle, not the value.
  - A class inside a class, with a private field of the same name as a rune field of the outer one, had its own field rewritten.
  - A rune imported under another name (`import { $state as s }`) was an "unknown rune". It now compiles.
  - `$inspect.trace()` without a label in a file whose name has a quote made code that did not parse.
  - Vue: a component with both `<script>` and `<script setup>` has only `<script setup>` compiled. Runes in the plain `<script>` are now a compile error, not a failure when they run.

## 0.11.1

No changes in this release.

## 0.11.0

### Minor Changes

- 66f5bf1: Vue: `$inspect.trace()` works as the first statement of an `$effect` or `$effect.pre`. It logs why the effect ran again, from what Vue reports to a watcher (development builds). In `$derived.by` it is still a compile error, and in Angular too. The compiler takes a `trace` option in a target.

## 0.10.0

No changes in this release.

## 0.9.0

### Minor Changes

- 6d42340: `$effect.tracking()` in Angular: `true` while a `computed`, an effect or a template reads it, `false` in a constructor, an event handler and inside `untrack`. It was a compile error. The compiler of `@re-runes/transform` takes a `tracking` option in its `Target` for a framework whose runtime exports `tracking()`; without it the error stays.

### Patch Changes

- 0ecf8b6: Fixes for the compiler of Vue and Angular (0.7.1): type wrappers (`!`, `as`, `satisfies`, `<T>`) around rune calls and local functions are looked through, and only on rune bindings; names that the compiler adds cannot collide with yours; `import type * as`, `export type { derived }`, accessor fields and constructor parameter properties compile.
- 3085db9: A rune assigned to a private field in the constructor (`this.#count = $state(0)`) is compiled in Vue and Angular. Before, the call was left as it was and ran as "$state is not defined" with no error from the compiler. The declaration `#count: number;` keeps its name and loses its type, as a public field's does.

## 0.7.0

### Minor Changes

- First release. The compiler that `@re-runes/vue` and `@re-runes/angular` use: it rewrites `$state`, `$derived`, `$effect` and `$inspect` into handles with `.value` (a Vue `ref`, an Angular signal), for a file that imports the framework's package. A `Target` says what is the framework's: its package, the module that generated code imports from, the helpers that come from the framework itself, and whether an instance is marked raw. Apps use it through a framework package, not directly.
