// A `Resource<User>` goes where any resource is taken, such as the prop of a component that only shows why there
// is no answer. `tsc` is the check (`npm run typecheck`).
import type { Resource as Core } from '@re-runes/core/reactivity';
import { test } from 'vitest';
import type { Resource } from '../src/reactivity';

interface User {
  name: string;
}

test('a resource of one type is a resource of a wider one', () => {
  const takes = (_own: Resource<unknown>, _core: Core<unknown>) => {};
  (user: Resource<User>) => takes(user, user);
});
