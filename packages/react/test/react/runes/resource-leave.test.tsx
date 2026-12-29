// `clear()` just after the page that reads the resource was left sends no request (M62). Without `act`, which would hold
// back the render that React does in a microtask.
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App, Routed, go } from '../sources/resource-leave';
import { cart, leave, requests, route } from '../sources/resource-leave.rune';

// What has to appear is waited for: React renders and subscribes in tasks of its own, which take longer than any fixed
// time on a busy machine. `settle` is only for what must not happen after that.
const shows = (container: HTMLElement, text: string) =>
  vi.waitFor(() => expect(container.textContent).toBe(text), { timeout: 5000 });
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 20));
const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let before: boolean | undefined;
beforeEach(() => {
  before = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = false;
});
afterEach(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = before;
});

test('leaving a page and clearing what it showed', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  root.render(<App />);
  await shows(container, 'two shirts');
  expect(requests).toHaveLength(1);

  leave();
  await shows(container, 'home');
  await settle();
  expect(requests).toHaveLength(1);
  expect(cart.current).toBeUndefined();

  // Back on the page it is asked for again.
  route.path = '/cart';
  await shows(container, 'two shirts');
  expect(requests).toHaveLength(2);

  // With the page open, a clear fetches.
  cart.clear();
  await vi.waitFor(() => expect(requests).toHaveLength(3), { timeout: 5000 });
  await settle();
  await shows(container, 'two shirts');
  expect(requests).toHaveLength(3);
  root.unmount();
});

test('in a transition the page is still there, so its request is sent', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  root.render(<Routed />);
  // Set by an effect of the parent, so the page below it reads the resource by then.
  await vi.waitFor(() => expect(go.inTransition).toBeDefined(), { timeout: 5000 });
  await shows(container, 'two shirts');
  const before = requests.length;
  go.inTransition!('/');
  cart.clear();
  await shows(container, 'home');
  await settle();
  expect(requests).toHaveLength(before + 1);
  root.unmount();
});
