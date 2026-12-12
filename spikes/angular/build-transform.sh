#!/bin/sh
# Bundles the transform (a copy of packages/vue/src/transform.ts, changed for Angular) for the builder.
../../node_modules/.bin/esbuild builders/src/transform.ts --bundle --platform=node --format=cjs --outfile=builders/runes-transform.cjs --log-level=warning
