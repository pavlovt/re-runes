---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
---

The `re-runes: ` warnings of the browser now reach the terminal of a Vite 5, 6 or 7 dev server too, when an AI coding assistant runs it, as Vite 8 does on its own. A production build has none of it.

The Vite plugins of `@re-runes/react` and `@re-runes/vue` now return a list of two plugins. `plugins: [reRunes()]` works as before; code that reads `reRunes().name` or another property of the plugin must take the first item.
