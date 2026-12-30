---
'@re-runes/angular': minor
---

`ng add @re-runes/angular` adds `provideRunesServer()` to the server config of an app that renders on a server, so that a write to shared state while a request renders is refused without a further step. It finds the file with `provideServerRendering(...)` from the `server` entry of the build, and when it does not recognise the config it changes nothing and prints the two lines to add. In development, a server that renders with no request guard warns once in the terminal.
