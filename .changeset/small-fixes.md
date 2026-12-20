---
'@re-runes/core': patch
'@re-runes/react': patch
'@re-runes/transform': patch
---

Devtools: a time-travel message with `__proto__` or inherited keys no longer writes them into the state. ESLint: an import from a module named `toString` no longer crashes the rule. Compiler: a spread argument to a rune, such as `$state(...a)`, is a clear error with a code frame and not a Babel TypeError.
