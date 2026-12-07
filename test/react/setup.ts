import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

declare module 'vitest' {
  interface ProvidedContext {
    compiler: boolean;
  }
}

afterEach(cleanup);
