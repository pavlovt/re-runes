// `bindResource` binds Angular's `resource` (M64): the source reads a signal, and what the client calls old is asked for again.
import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expect, it, vi } from 'vitest';
import { bindResource, fetchClient } from '../src/reactivity.ts';

const asked: string[] = [];
const olds = new Set<() => void>();
const resource = bindResource({
  ...fetchClient({
    baseURL: '/api',
    fetch: (async (url: RequestInfo | URL) => {
      asked.push(String(url));
      return Response.json({ at: String(url), n: asked.length });
    }) as typeof fetch,
  }),
  follow(old) {
    olds.add(old);
    return () => olds.delete(old);
  },
});
const done = signal(false);

@Component({ selector: 'app-todos', template: `<p>{{ todos.current ? todos.current.at + ' ' + todos.current.n : 'loading' }}</p>` })
class Todos {
  todos = resource<{ at: string; n: number }>(() => ({ url: '/todos', query: { done: done() } }), { staleTime: Infinity });
}

it('a component shows a bound resource, follows its source, and hears the client', async () => {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const fixture = TestBed.createComponent(Todos);
  fixture.autoDetectChanges();
  const shows = (text: string) =>
    vi.waitFor(() => expect(fixture.nativeElement.textContent).toBe(text), { timeout: 5000 });
  await shows('/api/todos?done=false 1');

  done.set(true);
  await shows('/api/todos?done=true 2');

  expect(olds.size).toBe(1);
  for (const old of olds) old();
  await shows('/api/todos?done=true 3');

  fixture.destroy();
  await vi.waitFor(() => expect(olds.size).toBe(0), { timeout: 5000 });
});
