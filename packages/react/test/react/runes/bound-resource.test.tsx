// A resource of `bindResource` in a component (M64): the source gives the call and reads `$state`, and what the
// client calls old is asked for again.
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Todos } from '../sources/bound-resource';
import { asked, filter, olds } from '../sources/bound-resource.rune';

const shows = (container: HTMLElement, text: string) =>
  vi.waitFor(() => expect(container.textContent).toBe(text), { timeout: 5000 });
const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let before: boolean | undefined;
beforeEach(() => {
  before = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = false;
});
afterEach(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = before;
});

test('a component shows a bound resource, follows its source, and hears the client', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  root.render(<Todos />);
  await shows(container, '/api/todos?done=false 1');

  filter.done = true;
  await shows(container, '/api/todos?done=true 2');

  expect(olds.size).toBe(1);
  for (const old of olds) old();
  await shows(container, '/api/todos?done=true 3');
  expect(asked).toHaveLength(3);

  root.unmount();
  await vi.waitFor(() => expect(olds.size).toBe(0), { timeout: 5000 });
  filter.done = false;
});
