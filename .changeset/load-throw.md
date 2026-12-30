---
'@re-runes/core': minor
---

`resource`: `load({ throw: true })` rejects with what the request threw, so that a loader or a Server Component can log a failed request, answer with an error page, or tell it from an idle source. On the server `error` shows nothing after a failed `load()` (the HTML has to match what the browser shows while it hydrates), and `load()` without the option still gives `undefined` and never rejects. The type of the option is `ResourceLoadOptions`.
