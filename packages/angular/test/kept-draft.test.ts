// What was typed over a $derived is lost only when something that it read changes, as in Svelte, and not when another
// field of the same object does (M62, G). The same in packages/react/test/react/runes/kept-draft.test.tsx.
import { Component, computed as ngComputed, provideZonelessChangeDetection, signal, untracked } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ref, writableDerived } from '../src/internal';
import { createSubscriber } from '../src/reactivity';
import { Search, answers, createForm, type Form } from './sources/kept-draft.rune';

/** A page shows all of it, so that Angular follows it. */
@Component({
  selector: 'app-page',
  template: `{{ form.shown.join() }} {{ form.heading }} {{ form.held.size }}`,
})
class Page {
  form: Form = createForm();
}

const tick = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  TestBed.tick();
};
async function open(): Promise<Form> {
  TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  const fixture = TestBed.createComponent(Page);
  await tick();
  return fixture.componentInstance.form;
}
const MINE = ['mine', 'mine', 'mine', 99, 99, 'mine'];

it('a field that was not read keeps the drafts, however often', async () => {
  const form = await open();
  expect(form.shown).toEqual(['text a', 'pen', 'pen in Sofia', 3, 2, 'x']);
  form.type();
  await tick();
  for (const change of [
    () => form.search.hits++,
    () => (form.item.done = true),
    () => (form.item.id = 9),
    () => (form.items[1]!.name = 'other'),
    () => form.notes.set('b', 'y'),
  ]) {
    change();
    await tick();
    expect(form.shown).toEqual(MINE);
    form.type();
    await tick();
  }
});

it('a field that was read resets those that read it, also when the result is the same', async () => {
  const form = await open();
  form.type();
  form.search.text = 'b';
  await tick();
  expect(form.shown).toEqual(['text b', ...MINE.slice(1)]);
  form.type();
  form.item.name = 'ink';
  await tick();
  expect(form.shown).toEqual(['mine', 'ink', 'ink in Sofia', 3, 99, 'mine']);
  form.type();
  form.item.address.city = 'Varna';
  form.notes.set('a', 'z');
  await tick();
  expect(form.shown).toEqual(['mine', 'mine', 'ink in Varna', 99, 99, 'z']);
  form.type();
  form.items.push({ ...form.item });
  await tick();
  expect(form.shown).toEqual(['mine', 'mine', 'mine', 99, 3, 'mine']);
});

it('another instance or item resets them, also one that gives the same', async () => {
  const form = await open();
  form.type();
  form.search = new Search();
  form.picked = 1;
  await tick();
  expect(form.shown).toEqual(['text a', 'pen', 'pen in Sofia', 3, 99, 'mine']);
  form.type();
  form.item.address = { city: 'Sofia' };
  await tick();
  expect(form.shown).toEqual(['mine', 'mine', 'pen in Sofia', 99, 99, 'mine']);
});

it('what is assigned after the change that would reset it stands', async () => {
  const form = await open();
  form.item.name = 'ink';
  form.type();
  await tick();
  expect(form.shown).toEqual(MINE);
  form.item.done = true;
  await tick();
  expect(form.shown).toEqual(MINE);
  form.item.name = 'cap';
  await tick();
  expect(form.shown).toEqual(['mine', 'cap', 'cap in Sofia', 3, 99, 'mine']);
});

it('one that holds an item in a Map is not stale', async () => {
  const form = await open();
  const held = () => form.held.get('held')?.done;
  form.item.done = true;
  await tick();
  expect(held()).toBe(true);
  form.unhold();
  form.item.done = false;
  await tick();
  expect(held()).toBeUndefined();
  form.picked = 1;
  form.item.done = true;
  await tick();
  expect(held()).toBe(true);
});

it('an answer that is fetched again keeps the draft of a $derived of the data', async () => {
  const form = await open();
  answers.at(-1)!('one');
  await tick();
  expect(form.heading).toBe('one');
  form.type();
  void form.title.refetch();
  await tick();
  expect([form.title.loading, form.heading]).toEqual([true, 'mine']);
  answers.at(-1)!('two');
  await tick();
  expect([form.title.loading, form.heading]).toEqual([false, 'two']);
});

describe('what else an assigned $derived can read', () => {
  const item = () => ref({ name: 'pen', done: false });

  it('a signal of Angular, a computed of Angular, and what it reads untracked', () => {
    const its = item();
    const plain = signal(1);
    const doubled = ngComputed(() => (its.value.done ? 10 : its.value.name.length));
    const draft = writableDerived(() => `${plain()} ${doubled()} ${untracked(() => its.value.done)}`);
    expect(draft.value).toBe('1 3 false');
    draft.value = 'mine';
    // The computed gives the same.
    its.value.name = 'ink';
    expect(draft.value).toBe('mine');
    its.value.done = true;
    expect(draft.value).toBe('1 10 true');
    draft.value = 'mine';
    plain.set(2);
    expect(draft.value).toBe('2 10 true');
    draft.value = 'mine';
    its.value.name = 'longer';
    expect(draft.value).toBe('mine');
  });

  it('what is only read untracked does not reset it', () => {
    const its = item();
    const draft = writableDerived(() => `${its.value.name} ${untracked(() => its.value.done)}`);
    void draft.value;
    draft.value = 'mine';
    its.value.done = true;
    expect(draft.value).toBe('mine');
    its.value.name = 'ink';
    expect(draft.value).toBe('ink true');
  });

  it('other keys on another run', () => {
    const its = ref({ first: true, a: 'a', b: 'b' });
    const draft = writableDerived(() => (its.value.first ? its.value.a : its.value.b));
    draft.value = 'mine';
    its.value.b = 'b2';
    expect(draft.value).toBe('mine');
    its.value.first = false;
    expect(draft.value).toBe('b2');
    draft.value = 'mine';
    its.value.a = 'a2';
    expect(draft.value).toBe('mine');
    its.value.b = 'b3';
    expect(draft.value).toBe('b3');
  });

  it('a value from outside', () => {
    let now = 1;
    let update = () => {};
    const follow = createSubscriber((changed) => void (update = changed));
    const draft = writableDerived(() => (follow(), now));
    expect(draft.value).toBe(1);
    draft.value = 99;
    expect(draft.value).toBe(99);
    now = 2;
    update();
    expect(draft.value).toBe(2);
  });

  it('an error, until it is assigned or what it read changes', () => {
    const its = item();
    const draft = writableDerived(() => {
      if (its.value.name === 'pen') throw new Error('no pen');
      return its.value.name;
    });
    expect(() => draft.value).toThrow('no pen');
    its.value.name = 'ink';
    expect(draft.value).toBe('ink');
    its.value.name = 'pen';
    expect(() => draft.value).toThrow('no pen');
  });
});
