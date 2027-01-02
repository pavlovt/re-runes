---
'@re-runes/react': patch
---

A library hook that throws a promise it keeps for its client no longer stays on the Suspense fallback. A component that suspends as it mounts, or after state that the client reads has changed, gets the same client again when React retries it.
