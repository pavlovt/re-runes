// `clear()` just after the page that reads the resource was left sends no request (M62). Without `act`, which would hold
// back the render that React does in a microtask.
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { App, Routed, go } from '../sources/resource-leave';
import { cart, leave, requests, route } from '../sources/resource-leave.rune';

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
  await settle();
  expect(container.textContent).toBe('two shirts');
  expect(requests).toHaveLength(1);

  leave();
  await settle();
  expect(container.textContent).toBe('home');
  expect(requests).toHaveLength(1);
  expect(cart.current).toBeUndefined();

  // Back on the page it is asked for again.
  route.path = '/cart';
  await settle();
  expect(container.textContent).toBe('two shirts');
  expect(requests).toHaveLength(2);

  // With the page open, a clear fetches.
  cart.clear();
  await settle();
  expect(requests).toHaveLength(3);
  expect(container.textContent).toBe('two shirts');
  root.unmount();
});

test('in a transition the page is still there, so its request is sent', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  root.render(<Routed />);
  await settle();
  const before = requests.length;
  go.inTransition!('/');
  cart.clear();
  await settle();
  expect(container.textContent).toBe('home');
  expect(requests).toHaveLength(before + 1);
  root.unmount();
});
