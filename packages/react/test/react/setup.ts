import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

declare module 'vitest' {
  interface ProvidedContext {
    compiler: boolean;
  }
}

afterEach(cleanup);

// Node 26 has its own localStorage global, which hides jsdom's.
declare const jsdom: { window: Window };
if (typeof jsdom !== 'undefined') {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    Object.defineProperty(globalThis, name, { configurable: true, value: jsdom.window[name] });
  }
}
