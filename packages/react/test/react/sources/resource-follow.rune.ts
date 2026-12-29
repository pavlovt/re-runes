import { $state } from '@re-runes/react';
import { resource } from '@re-runes/react/reactivity';

export const route = $state({ path: '/todos', second: false });
export const counts = { started: 0, stopped: 0, asked: 0 };
/** What a client would keep of those that listen to it. */
export const followers = new Set<{ invalidate(): Promise<void> }>();

export const todos = resource(async () => `list ${++counts.asked}`, {
  staleTime: Infinity,
  follow: (followed) => {
    counts.started++;
    followers.add(followed);
    return () => {
      counts.stopped++;
      followers.delete(followed);
    };
  },
});

/** As a client does when a write made its answers old. */
export function old() {
  for (const follower of followers) void follower.invalidate();
}
