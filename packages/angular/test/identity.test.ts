import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  Injector,
  Input,
  computed,
  runInInjectionContext,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { proxyVersion } from '@re-runes/core';
import { describe, expect, it } from 'vitest';
import { effect, effectPre, reactive, ref, snapshot } from '../src/internal.ts';
import { ReactiveMap, ReactiveSet } from '../src/reactivity.ts';

type Item = { id: number; name: string };

const gc = (globalThis as { gc?: () => void }).gc;
const inContext = <T>(fn: () => T): T => TestBed.runInInjectionContext(fn);
const tick = () => TestBed.inject(ApplicationRef).tick();
const injector = () =>
  Injector.create({ providers: [], parent: TestBed.inject(Injector) }) as Injector & { destroy(): void };
const list = (): Item[] =>
  reactive([
    { id: 1, name: 'a' },
    { id: 2, name: 'b' },
    { id: 3, name: 'c' },
  ]);

describe('an item of deep state is one object', () => {
  it('1 is the same on every read', () => {
    const l = list();
    expect(l[0]).toBe(l[0]);
  });

  it('2 is found by indexOf, includes and lastIndexOf', () => {
    const l = list();
    expect(l.indexOf(l[0]!)).toBe(0);
    expect(l.indexOf(l[2]!)).toBe(2);
    expect(l.includes(l[1]!)).toBe(true);
    expect(l.lastIndexOf(l[2]!)).toBe(2);
  });

  it('3 is the one that splice(indexOf(item), 1) removes', () => {
    const l = list();
    const item = l[1]!;
    l.splice(l.indexOf(item), 1);
    expect(l.map((x) => x.id)).toEqual([1, 3]);
  });

  it('4 comes out of search and iteration as the item that indexing gives', () => {
    const l = list();
    expect(l.find((x) => x.id === 1)).toBe(l[0]);
    expect([...l][0]).toBe(l[0]);
    expect(l.filter(() => true)[0]).toBe(l[0]);
    expect(l.slice(0)[0]).toBe(l[0]);
    expect(l.map((x) => x)[0]).toBe(l[0]);
    expect([...l.entries()][0]![1]).toBe(l[0]);
    expect([...l.values()][0]).toBe(l[0]);
    expect(l.at(-1)).toBe(l[2]);
    const seen: boolean[] = [];
    l.forEach((x, i, arr) => seen.push(x === l[i], arr === l));
    expect(seen).toEqual([true, true, true, true, true, true]);
    expect((l as any).findLast(() => true)).toBe(l[2]);
    expect((l as any).toReversed()[0]).toBe(l[2]);
  });

  it('5 comes out of a writer as the item that indexing gave', () => {
    const l = list();
    const last = l[2];
    expect(l.pop()).toBe(last);
    const first = l[0];
    expect(l.splice(0, 1)[0]).toBe(first);
    expect(l.reverse()).toBe(l);
    expect(l.sort()).toBe(l);
  });

  it('6 is followed by a computed that got it by iteration or find', () => {
    const l = list();
    const iterated = [...l][0]!;
    const found = l.find((x) => x.id === 2)!;
    const a = computed(() => iterated.name);
    const b = computed(() => found.name);
    expect([a(), b()]).toEqual(['a', 'b']);
    l[0]!.name = 'A';
    l[1]!.name = 'B';
    expect([a(), b()]).toEqual(['A', 'B']);
  });

  it('7 is followed by an OnPush row that got it from filter()', async () => {
    const items = reactive([
      { id: 1, name: 'a' },
      { id: 2, name: 'b' },
    ]);
    @Component({
      selector: 'row',
      template: '{{ item.name }}',
      changeDetection: ChangeDetectionStrategy.OnPush,
    })
    class Row {
      @Input() item!: Item;
    }
    @Component({
      selector: 'rows',
      imports: [Row],
      template: '@for (item of items.filter(keep); track item) {<row [item]="item" />|}',
      changeDetection: ChangeDetectionStrategy.OnPush,
    })
    class Rows {
      items = items;
      keep = () => true;
    }
    const f = TestBed.createComponent(Rows);
    await f.whenStable();
    expect(f.nativeElement.textContent).toBe('a|b|');
    items[1]!.name = 'B';
    await f.whenStable();
    expect(f.nativeElement.textContent).toBe('a|B|');
    items.splice(items.indexOf(items[0]!), 1);
    await f.whenStable();
    expect(f.nativeElement.textContent).toBe('B|');
  });

  // The guard `runs < 30` makes a regression fail instead of hang.
  it.each([
    ['effectPre', effectPre],
    ['effect', effect],
  ] as const)('8 is pushed to by an %s that runs once', (_, make) => {
    let runs = 0;
    inContext(() => {
      const log = reactive<number[]>([]);
      make(() => {
        runs++;
        if (runs < 30) log.push(runs);
      });
    });
    for (let i = 0; i < 5; i++) tick();
    expect(runs).toBe(1);
  });

  it('9 stays the same through a handle, push and another reactive', () => {
    const l = list();
    const item = l[0]!;
    const before = proxyVersion(item)!.subs.size;
    const h = ref<unknown>(null);
    for (let i = 0; i < 100; i++) h.value = l[0];
    expect(h.value).toBe(l[0]);
    expect(proxyVersion(l[0]!)!.subs.size).toBe(before);
    l.push(l[0]!);
    expect(l[3]).toBe(l[0]);
    expect(reactive({ item: l[0] }).item).toBe(l[0]);
    expect(reactive({ inner: { item: l[1] } }).inner.item).toBe(l[1]);
  });

  it('10 is followed after the component that made its view is gone', () => {
    const store = { item: null as unknown as { name: string } };
    const a = injector();
    runInInjectionContext(a, () => {
      store.item = (ref([{ name: 'x' }]).value as { name: string }[])[0]!;
    });
    a.destroy();
    const c = computed(() => store.item.name);
    expect(c()).toBe('x');
    store.item.name = 'y';
    expect(c()).toBe('y');
    const b = injector();
    expect(runInInjectionContext(b, () => ref(store.item).value)).toBe(store.item);
  });

  it('11 has one subscriber however many components held it', () => {
    const store = { item: null as unknown as { name: string } };
    const first = injector();
    runInInjectionContext(first, () => {
      store.item = (ref([{ name: 'x' }]).value as { name: string }[])[0]!;
    });
    const c = computed(() => store.item.name);
    expect(c()).toBe('x');
    const injectors = Array.from({ length: 5 }, injector);
    for (const one of injectors) runInInjectionContext(one, () => ref(store.item));
    for (const one of injectors) one.destroy();
    first.destroy();
    expect(proxyVersion(store.item)!.subs.size).toBe(1);
    store.item.name = 'y';
    expect(c()).toBe('y');
  });

  it('12 moved from one root to another is followed there', () => {
    const todo = reactive([{ name: 'a' }]);
    const done = reactive<{ name: string }[]>([]);
    const item = todo[0]!;
    done.push(todo.shift()!);
    expect(done[0]).toBe(item);
    const c = computed(() => done[0]!.name);
    expect(c()).toBe('a');
    done[0]!.name = 'b';
    expect(c()).toBe('b');
  });

  it('13 comes out of ReactiveSet and ReactiveMap as it went in', () => {
    const l = list();
    const s = new ReactiveSet([l[0]]);
    const m = new ReactiveMap<string, Item>();
    m.set('k', l[0]!);
    expect(s.has(l[0])).toBe(true);
    expect([...s][0]).toBe(l[0]);
    expect(m.get('k')).toBe(l[0]);
    expect([...m.values()][0]).toBe(l[0]);
    const c = computed(() => m.get('k')!.name);
    expect(c()).toBe('a');
    l[0]!.name = 'A';
    expect(c()).toBe('A');
  });

  it('14 leaves a function, and a class held in state, as it is', () => {
    class Comp {
      static cmp = 1;
    }
    const fn = () => 1;
    const s = reactive({
      tabs: [{ c: Comp }],
      cb: fn,
      first() {
        return this.tabs[0];
      },
    });
    expect(s.tabs[0]!.c).toBe(Comp);
    expect(s.cb).toBe(fn);
    expect(s.first()).toBe(s.tabs[0]);
    expect(s.tabs.map).toBe(s.tabs.map);
  });

  it('15 is still an array, JSON and a snapshot', () => {
    const l = list();
    expect(Array.isArray(l)).toBe(true);
    expect(JSON.stringify(l[0])).toBe('{"id":1,"name":"a"}');
    expect(snapshot(l)).toEqual([
      { id: 1, name: 'a' },
      { id: 2, name: 'b' },
      { id: 3, name: 'c' },
    ]);
    expect(() => structuredClone(l)).toThrow();
    expect(structuredClone(snapshot(l))[0]).toEqual({ id: 1, name: 'a' });
  });

  it.skipIf(!gc)('16 goes with its list, with the views and subscribers', async () => {
    const seen: WeakRef<object>[] = [];
    (() => {
      for (let r = 0; r < 20; r++) {
        const l = reactive(Array.from({ length: 50 }, (_, i) => ({ i, tags: [i] })));
        for (const item of l) {
          seen.push(new WeakRef(item));
          seen.push(new WeakRef(item.tags));
        }
        const c = computed(() => l.map((x) => x.i).join());
        c();
        seen.push(new WeakRef(l));
      }
    })();
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      gc!();
    }
    expect(seen.filter((r) => r.deref() !== undefined).length).toBe(0);
  });

  it('17 comes out of a getter as it does from indexing', async () => {
    type Task = { name: string; done: boolean };
    const s = reactive({
      items: [{ name: 'a', done: true }] as Task[],
      get done() {
        return this.items.filter((t) => t.done);
      },
    });
    expect(s.done[0]).toBe(s.items[0]);
    expect(s.done.indexOf(s.items[0]!)).toBe(0);
    const held = s.done[0]!;
    const c = computed(() => held.name);
    expect(c()).toBe('a');
    s.items[0]!.name = 'A';
    expect(c()).toBe('A');

    @Component({
      selector: 'task',
      template: '{{ item.name }}',
      changeDetection: ChangeDetectionStrategy.OnPush,
    })
    class TaskRow {
      @Input() item!: Task;
    }
    @Component({
      selector: 'tasks',
      imports: [TaskRow],
      template: '@for (item of s.done; track item) {<task [item]="item" />|}',
      changeDetection: ChangeDetectionStrategy.OnPush,
    })
    class Tasks {
      s = s;
    }
    const f = TestBed.createComponent(Tasks);
    await f.whenStable();
    expect(f.nativeElement.textContent).toBe('A|');
    s.items[0]!.name = 'Z';
    await f.whenStable();
    expect(f.nativeElement.textContent).toBe('Z|');

    const set = new ReactiveSet<Task>();
    const st = reactive({
      items: [{ name: 'x', done: false }] as Task[],
      get picked() {
        return set.has(this.items[0]!);
      },
    });
    set.add(st.items[0]!);
    expect(st.picked).toBe(true);
  });

  it('18 keeps an object that has state as its prototype', () => {
    const s = reactive({ a: { n: 1 } });
    const t = reactive<{ c?: object }>({});
    const child = Object.create(s.a) as object;
    t.c = child;
    expect(t.c).toBe(child);
  });
});
