// A `Resource<User>` goes where any resource is taken, such as the prop of a component that only shows why there
// is no answer. `tsc` is the check (`npm run typecheck`): a plain assignment, as an app makes it. `toExtend` of
// `expectTypeOf` compares members its own way and refuses `set`.
import { test } from 'vitest';
import type { Pages, Resource } from '../src/reactivity';

interface User {
  name: string;
}

test('a resource of one type is a resource of a wider one', () => {
  const takes = (_any: Resource<unknown>, _objects?: Resource<object>) => {};
  const pagesTake = (_any: Pages<unknown>) => {};
  (user: Resource<User>, there: Resource<User, User, string>, pages: Pages<User>) => {
    takes(user, user);
    takes(there, there);
    takes(pages);
    pagesTake(pages);
  };
});
