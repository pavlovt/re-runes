// `follow` of a resource (M64): it runs while the resource is read, and ends with the component that made it.
import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expect, it, vi } from 'vitest';
import { resource } from '../src/reactivity.ts';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 50));

const counts = { started: 0, stopped: 0, asked: 0 };
const followers = new Set<{ invalidate(): Promise<void> }>();
const path = signal('/todos');

@Component({ selector: 'app-todos', template: `<p>{{ todos.current ?? 'loading' }}</p>` })
class Todos {
  todos = resource(async () => `list ${++counts.asked}`, {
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
}

@Component({ selector: 'app-root', imports: [Todos], template: `@if (path() === '/todos') { <app-todos /> } @else { <p>home</p> }` })
class App {
  path = path;
}

it('is followed while its component is there, and what follows makes it ask again', async () => {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const fixture = TestBed.createComponent(App);
  fixture.autoDetectChanges();
  const shows = (text: string) =>
    vi.waitFor(() => expect(fixture.nativeElement.textContent).toContain(text), { timeout: 5000 });
  await shows('list 1');
  expect(counts).toMatchObject({ started: 1, stopped: 0 });

  for (const follower of followers) void follower.invalidate();
  await shows('list 2');

  path.set('/');
  await shows('home');
  await settle();
  expect(counts).toMatchObject({ started: 1, stopped: 1 });
  expect(followers.size).toBe(0);
});
