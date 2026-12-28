---
'@re-runes/vue': minor
'@re-runes/react': minor
---

The oldest versions that are declared to work are now ones that do:

- `@re-runes/vue` needs Vue 3.5.12 or later. Up to 3.5.11, Vue runs a watcher once during a server render, so an `$effect` ran on the server.
- `withReRunes` needs Next.js 15.0.4 or later (or 16). Earlier 15.0 releases ask for a release candidate of React 19, and cannot be installed beside the React that `@re-runes/react` needs.
