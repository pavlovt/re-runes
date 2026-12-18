// A server for the TanStack Query page, kept in memory, with a short delay.
import { QueryClient, queryOptions } from '@tanstack/react-query';
import { setQueryClient } from '@re-runes/react/query';

export type Todo = { id: number; title: string; done: boolean };

const todos: Todo[] = [
  { id: 1, title: 'Write', done: false },
  { id: 2, title: 'Test', done: true },
];

const later = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(structuredClone(value)), 20));

// What the tests read: how often the server was asked for todos.
declare global {
  interface Window {
    fetches?: number;
  }
}

// `signal` is what a real `fetch(url, { signal })` takes; the stand-in has nothing to abort.
export function fetchTodos(status: 'all' | 'open', _signal?: AbortSignal): Promise<Todo[]> {
  window.fetches = (window.fetches ?? 0) + 1;
  return later(status === 'open' ? todos.filter((todo) => !todo.done) : todos);
}

export function fetchTodo(id: number): Promise<Todo> {
  return later(todos.find((todo) => todo.id === id)!);
}

export function addTodo(todo: { title: string }): Promise<Todo> {
  const added = { id: todos.length + 1, title: todo.title, done: false };
  todos.push(added);
  return later(added);
}

export function renameTodo(id: number, title: string): Promise<Todo> {
  const todo = todos.find((todo) => todo.id === id)!;
  todo.title = title;
  return later(todo);
}

// A key and its fetch, written once.
export const todosQuery = (status: 'all' | 'open') =>
  queryOptions({ queryKey: ['todos', status], queryFn: () => fetchTodos(status) });
export const todoQuery = (id: number) => queryOptions({ queryKey: ['todo', id], queryFn: () => fetchTodo(id) });

export const queryClient = new QueryClient();
setQueryClient(queryClient);
