---
'@re-runes/react': minor
---

Add state in the URL's search parameters. `searchParam(name, { default, parse, serialize, history })` in `@re-runes/react/reactivity` is a variable on `?name=…` for pages without a router, kept in step across components and with Back and Forward. `useSearchParam` in the new `@re-runes/react/next/navigation` does the same through the Next.js App Router, so server rendering sees the same value. `next` is an optional peer dependency.
