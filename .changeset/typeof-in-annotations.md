---
'@re-runes/transform': patch
---

Angular and Vue: `typeof n` of a rune variable is the type of its value in every place of a type. In a variable annotation, a parameter, a return type and a `declare` it was the type of the handle, which failed the type check of an Angular build (`const a: typeof n = 1` after `let n = $state(0)`).
