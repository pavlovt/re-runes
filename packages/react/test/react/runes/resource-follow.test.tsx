// `follow` of a resource in components (M64): one subscription while something shows it, also in StrictMode and when
// one component replaces another, and none after the page is left. Without `act`, as resource-leave.test.tsx.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../sources/resource-follow';
import { counts, followers, old, route } from '../sources/resource-follow.rune';

const shows = (container: HTMLElement, text: string) =>
  vi.waitFor(() => expect(container.textContent).toBe(text), { timeout: 5000 });
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 20));
const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let before: boolean | undefined;
beforeEach(() => {
  before = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = false;
  route.path = '/todos';
  route.second = false;
});
afterEach(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = before;
});

for (const strict of [false, true]) {
  test(`one subscription while a page shows it${strict ? ', in StrictMode' : ''}`, async () => {
    const was = { ...counts };
    const container = document.createElement('div');
    const root = createRoot(container);
    root.render(strict ? <StrictMode><App /></StrictMode> : <App />);
    // The answer that is kept from the test before, or the first one.
    await vi.waitFor(() => expect(container.textContent).toMatch(/^list \d+$/), { timeout: 5000 });
    await settle();
    const first = Number(container.textContent!.slice(5));
    expect(counts.started - was.started).toBe(1);
    expect(counts.stopped - was.stopped).toBe(0);
    expect(followers.size).toBe(1);

    // What follows says that the answers are old: it is asked for again, and shown.
    old();
    await shows(container, `list ${first + 1}`);

    // Another component takes the place of the one that showed it: the subscription stays.
    route.second = true;
    await vi.waitFor(() => expect(container.querySelector('b')).not.toBeNull(), { timeout: 5000 });
    await settle();
    expect(counts.started - was.started).toBe(1);
    expect(counts.stopped - was.stopped).toBe(0);

    // The page is left: nothing listens any more, and what is old then asks for nothing.
    route.path = '/';
    await shows(container, 'home');
    await settle();
    expect(counts.stopped - was.stopped).toBe(1);
    expect(followers.size).toBe(0);
    old();
    await settle();
    expect(counts.asked).toBe(first + 1);

    // Back on the page it starts again.
    route.path = '/todos';
    await vi.waitFor(() => expect(counts.started - was.started).toBe(2), { timeout: 5000 });
    root.unmount();
    await settle();
    expect(counts.stopped - was.stopped).toBe(2);
  });
}
