---
'@re-runes/angular': patch
---

`$inspect` at module level of a rune file logs. It threw NG0203 in a development build, because `afterRenderEffect` needs an injection context, so the module did not load.
