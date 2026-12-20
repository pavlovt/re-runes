---
'@re-runes/react': minor
---

A shared value made in a plain file is now a compile error. In a file that is not a `.rune` file, `persisted(...)`, `resource(...)`, `searchParam(...)` and `entryState(...)` at the top level used to compile, and a component that read the value never updated. They now fail with the same message `new ReactiveMap()` already had, which says to rename the file to `.rune.ts`. For a `.test.`, `.spec.` or `.stories.` file the message says to move the value into a `.rune.ts` file and import it, because a renamed file would no longer be run.

What is still fine: `persisted`, `resource`, `searchParam` and `entryState` inside any function, in any file. A `new ReactiveMap()` (or another reactive class) is fine only inside a component or a hook, as before.

One more break: the namespace form `new R.ReactiveMap()` used to be accepted anywhere. Now it is an error in a plain helper function and in a class field too, like the named form.

Three more fixes in the compiler. In a `.rune` file, a component that reads a top-level `new ReactiveMap()` or `new Store()` through a function of the same file is now rewritten, so it updates. A component that calls one of two functions that call each other, and read state, is rewritten whichever function comes first. A `.rune` file that imports only `@re-runes/react/query` or `@re-runes/react/devtools` is now marked as module code like any other.
