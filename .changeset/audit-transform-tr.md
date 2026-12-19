---
'@re-runes/transform': patch
'@re-runes/vue': patch
'@re-runes/angular': patch
---

Fixes for the compiler of Vue and Angular, from the audit of 0.13.0 (TR-1 to TR-9). What builds now, and what did not:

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
