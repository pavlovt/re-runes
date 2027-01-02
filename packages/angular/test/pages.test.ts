// `pages` and `keyed` in Angular: the reads of a list of pages update a template, and a member of a family is not
// released with the component that asks for it first.
import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, expect, it, vi } from 'vitest';
import { bindPages, keyed, pages, resource, resourceGroup, type PageContext } from '../src/reactivity.ts';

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

const reconnected: string[] = [];
const ask = async (name: string) => (reconnected.push(name), name);
const members = keyed((id: string) => resource(() => id, ask, { refetchOnReconnect: true }), { max: 0 });

@Component({
  selector: 'app-reconnect',
  template: `{{ one.current }} {{ list.current ? list.current.join() : '' }} {{ member.current }}`,
})
class Reconnect {
  one = resource(() => 'one', ask, { refetchOnReconnect: true });
  list = pages(() => 'list', ask, { refetchOnReconnect: true, next: () => undefined });
  member = members.of('member');
}

it('`refetchOnReconnect` asks again when the network returns, also for a list and a member of a family (D-46)', async () => {
  const fixture = TestBed.createComponent(Reconnect);
  fixture.autoDetectChanges();
  await shows(fixture, 'one list member');
  reconnected.length = 0;
  document.dispatchEvent(new Event('visibilitychange'));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(reconnected).toEqual([]);
  window.dispatchEvent(new Event('online'));
  await vi.waitFor(() => expect(reconnected.sort()).toEqual(['list', 'member', 'one']));
  fixture.destroy();
});

it('`max: 0` drops what was never read, and what was read stays and is named (D-36)', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  members.of('unread');
  const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
  members.of('other');
  expect(['member', 'unread', 'other'].map((id) => members.get(id) !== undefined)).toEqual([true, false, true]);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(String(warn.mock.calls[0]![0])).toContain('more than 0 resources that were read');
  now.mockRestore();
  warn.mockRestore();
});

const filter = signal('a');
const heard: string[] = [];
let fails = false;
let release = () => {};
const app = resourceGroup('app', { onError: (error, of) => heard.push(`${of}: ${(error as Error).message}`) });

@Component({ selector: 'app-dimmed', template: `{{ list.previous }} {{ list.moreError ? 'failed' : 'fine' }}` })
class Dimmed {
  list = pages(
    () => filter(),
    async (source, { cursor = 1 }: PageContext<number>) => {
      await new Promise<void>((resolve) => (release = resolve));
      if (fails) throw new Error('no');
      return `${source}${cursor}`;
    },
    { next: () => 2, keepPrevious: true, name: 'list', groups: [app] },
  );
}

it('M72, M73, D-31: a template that reads `previous` and `moreError` updates, and a group hears what failed', async () => {
  const fixture = TestBed.createComponent(Dimmed);
  fixture.autoDetectChanges();
  const { list } = fixture.componentInstance;
  await shows(fixture, 'false fine');
  release();
  await vi.waitFor(() => expect(list.current).toEqual(['a1']));
  filter.set('b');
  await shows(fixture, 'true fine');
  release();
  await shows(fixture, 'false fine');
  fails = true;
  const more = list.more();
  release();
  await more;
  await shows(fixture, 'false failed');
  expect(heard).toEqual(['list: no']);
});
