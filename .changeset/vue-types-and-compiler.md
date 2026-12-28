---
'@re-runes/vue': patch
'@re-runes/angular': patch
---

The `constructor` of a reactive built-in such as `ReactiveDate` is its class again, not a new bound function on each read. `new ReactiveDate()` and `new ReactiveDate(2024, 0)` type-check. Vue: `createContextStore` needs no argument for a store that takes none, and a plain `<script>` that only mentions a rune in a comment or a string is no longer a compile error.
