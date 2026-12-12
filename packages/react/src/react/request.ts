// Tells the guard in core when a request is rendering. React remembers a cached call
// only while it renders a request, so two calls give the same object only then: not in
// a Server Action or route handler, and never with the React that renders in the
// browser or to HTML.
//
// Every entry that can create state calls this itself, at the top of its module:
// package.json says the package has no side effects, so a bundler may leave out a
// module that is only imported, and with it what the module does.

import { cache } from 'react';
import { setServerRenderCheck } from '@re-runes/core';

const probe = cache(() => ({}));

export function serverRenderCheck(): void {
  setServerRenderCheck(() => {
    try {
      return probe() === probe();
    } catch {
      return false;
    }
  });
}
