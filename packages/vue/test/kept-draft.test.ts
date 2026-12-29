// What was typed over a $derived is lost only when something that it read changes, as in Svelte, and not when another
// field of the same object does (M62, G). The same in packages/react/test/react/runes/kept-draft.test.tsx.
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { Search, answers, createForm, type Form } from './sources/kept-draft.rune';

const tick = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
};
/** A page shows all of it, so that Vue follows it. */
async function open(): Promise<Form> {
  let form!: Form;
  mount(
    defineComponent(() => {
      form = createForm();
      return () => h('p', [form.shown.join(), form.heading, form.held.size]);
    }),
  );
  await tick();
  return form;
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
