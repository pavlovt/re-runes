---
'@re-runes/angular': patch
---

Angular: `$inspect` no longer logs, and the development warnings are off, in a browser production build that sets Angular's `ngDevMode` to false (the Angular CLI) or `process.env.NODE_ENV` to "production" (Vite, webpack). The check for development looked only at `process`, which a browser build does not have, so it said "development" there.

Angular: `node --max-old-space-size=4096 ng build` (or any other V8 option, with its value as a separate argument or not) no longer fails with ERR_WORKER_INVALID_EXEC_ARGV. The workers that the hook makes now leave out the options that Node refuses in a worker, and the preload is never added twice.
