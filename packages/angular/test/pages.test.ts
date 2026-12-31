// `pages` and `keyed` in Angular: the reads of a list of pages update a template, and a member of a family is not
// released with the component that asks for it first.
import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, expect, it, vi } from 'vitest';
import { bindPages, keyed, pages, resource, type PageContext } from '../src/reactivity.ts';

beforeEach(() => {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
});
const shows = (fixture: { nativeElement: HTMLElement }, text: string) =>
  vi.waitFor(() => expect(fixture.nativeElement.textContent).toBe(text), { timeout: 2000 });

const asked: string[] = [];
let answer!: () => void;
const name = signal('a');

@Component({
  selector: 'app-list',
  template: `{{ list.current ? list.current.join(' ') : '-' }} {{ list.hasMore }} {{ list.loadingMore }}`,
})
class List {
  list = pages(
    () => name(),
    (source, { cursor = 1 }: PageContext<number>) => {
      asked.push(`${source}${cursor}`);
      return new Promise<string>((resolve) => (answer = () => resolve(`${source}${cursor}`)));
    },
    { next: (last) => (last.endsWith('1') ? 2 : undefined), keepPrevious: true, staleTime: Infinity },
  );
}

it('P13: a template that reads `hasMore` and `loadingMore` updates', async () => {
  const fixture = TestBed.createComponent(List);
  fixture.autoDetectChanges();
  await shows(fixture, '- false false');
  answer();
  await shows(fixture, 'a1 true false');
  void fixture.componentInstance.list.more();
  await shows(fixture, 'a1 true true');
  name.set('b');
  await shows(fixture, 'a1 false false');
  answer();
  await shows(fixture, 'b1 true false');
  // The source is followed later than the write here: `more()` looks at it first.
  name.set('a');
  void fixture.componentInstance.list.more();
  await shows(fixture, 'a1 true true');
  answer();
  await shows(fixture, 'a1 a2 false false');
  expect(asked).toEqual(['a1', 'a2', 'b1', 'a2']);
  fixture.destroy();
});

const bound = bindPages({ send: async (call: { url: string; page?: number }) => `${call.url}${call.page ?? 1}` });

@Component({ selector: 'app-bound', template: `{{ list.current ? list.current.join(' ') : '-' }}` })
class BoundList {
  list = bound<string>(() => ({ url: '/a' }), { next: (_, first) => ({ ...first, page: 2 }) });
}

it('`bindPages` binds the `pages` of Angular', async () => {
  const fixture = TestBed.createComponent(BoundList);
  fixture.autoDetectChanges();
  await shows(fixture, '/a1');
  void fixture.componentInstance.list.more();
  await shows(fixture, '/a1 /a2');
  fixture.destroy();
});

const things = keyed((id: string) => resource(() => id, async (key) => key.toUpperCase()), { max: 2 });

@Component({ selector: 'app-first', template: `{{ thing.current ?? 'loading' }}` })
class First {
  thing = things.of('a');
}
@Component({ selector: 'app-thing', template: `{{ thing.current ?? 'loading' }}` })
class Thing {
  id = signal('a');
  get thing() {
    return things.of(this.id());
  }
}

it('K9: a member that a component asked for first still updates after it is gone', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const first = TestBed.createComponent(First);
  first.autoDetectChanges();
  const second = TestBed.createComponent(Thing);
  second.autoDetectChanges();
  await shows(second, 'A');
  first.destroy();
  things.get('a')!.set('after');
  await shows(second, 'after');
  second.componentInstance.id.set('b');
  await shows(second, 'B');
  things.get('b')!.set('again');
  await shows(second, 'again');
  expect(warn).not.toHaveBeenCalled();
  // More were read than `max`: they are kept, and named once.
  second.componentInstance.id.set('c');
  await shows(second, 'C');
  things.of('d');
  things.of('e');
  expect(things.get('a')).toBeDefined();
  expect(warn).toHaveBeenCalledTimes(1);
  second.destroy();
  warn.mockRestore();
});
