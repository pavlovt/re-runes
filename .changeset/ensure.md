---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

`ensure()` of a resource gives a fresh answer as it is, or waits for the request that runs, and sends one only if there is neither. `load()` always sends one, as before.

`refetch()` gives the answer, and waits for the newest request if a later one replaced its own. `load()` and `refetch()` no longer wait for a request that was replaced and whose fetcher does not listen to its `signal`.
