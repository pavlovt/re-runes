---
'@re-runes/vue': patch
'@re-runes/angular': patch
---

`stop()` of `$effect.root` does what core does when one of its effects calls it. An effect whose own cleanup stops the root does not run once more, and the cleanup of a run that stops the root is run. In Vue, a cleanup that throws no longer leaves the later effects running in a development build (the first error is thrown when all are stopped), and the cleanup of the root runs untracked.
