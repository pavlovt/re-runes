---
'@re-runes/react': minor
---

A shared value made at the top level of a plain file is now a compile error. In a file that is not a `.rune` file, `persisted(...)`, `resource(...)`, `searchParam(...)` and `entryState(...)` at module level, and `new R.ReactiveMap()` (or any other class) through a namespace import, used to compile, and a component that read the value never updated. They now fail with the same message as `new ReactiveMap()` already did, which says to rename the file to `.rune.ts`. The same calls inside a function, a component or a hook stay fine in any file.

Two more fixes in the compiler. In a `.rune` file, a component that reads a top-level `new ReactiveMap()` or `new Store()` through a function of the same file is now rewritten, so it updates. And a component that calls one of two functions that call each other, and read state, is rewritten whichever function comes first. A `.rune` file that imports only `@re-runes/react/query` or `@re-runes/react/devtools` is now marked as module code like any other.
