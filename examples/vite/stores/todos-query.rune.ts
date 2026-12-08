// A query shared by components without a hook: a QueryObserver whose key follows shared state.
import { QueryObserver } from '@tanstack/react-query';
import { $effect, $state } from '@re-runes/react';
import { fetchTodos, queryClient, type Todo } from './api';

export const filter = $state({ status: 'all' as 'all' | 'open' });

const observer = new QueryObserver<Todo[]>(queryClient, {
  queryKey: ['todos', filter.status],
  queryFn: () => fetchTodos('all'),
});

// `$state.raw`: TanStack's result is kept as it is, not copied into deep state.
let result = $state.raw(observer.getCurrentResult());
observer.subscribe((next) => {
  result = next;
});

export const todosQuery = {
  get result() {
    return result;
  },
};

export const stop = $effect.root(() => {
  $effect(() => {
    const status = filter.status;
    observer.setOptions({ queryKey: ['todos', status], queryFn: () => fetchTodos(status) });
  });
});
