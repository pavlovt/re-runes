// A resource of `bindResource` that a plain file makes (M64). The compiler refuses `resource` there, and cannot
// know this one, so the scan of imports takes a file that binds a resource for shared state: the component follows.
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Plain } from '../sources/bound-plain-view';

const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let before: boolean | undefined;
beforeEach(() => {
  before = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = false;
});
afterEach(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = before;
});

test('a component follows a bound resource that a plain file made', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  root.render(<Plain />);
  expect(container.textContent).toBe('');
  await vi.waitFor(() => expect(container.textContent).toBe('/plain'), { timeout: 5000 });
  root.unmount();
});
