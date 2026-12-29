// What a visitor typed over a $derived is lost only when something that the expression read changes, as in Svelte, and
// not when another field of the same instance or object does (M62, G).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { beforeEach, describe, expect, test } from 'vitest';
import {
  Holders,
  Indirect,
  OfAnswer,
  OfArray,
  OfBuilt,
  OfFactory,
  OfForm,
  OfInstance,
  OfInstanceProp,
  OfItem,
  OfPlain,
  OfProps,
  Through,
} from '../sources/kept-draft';
import { Search, answers, list, resetList, shop, title } from '../sources/kept-draft.rune';

const value = (id = 'draft') => (screen.getByTestId(id) as HTMLInputElement).value;
const text = (id: string) => screen.getByTestId(id).textContent;
const type = (typed: string, id = 'draft') => fireEvent.change(screen.getByTestId(id), { target: { value: typed } });
const click = (id: string) => fireEvent.click(screen.getByTestId(id));
const open = (page: ReactNode) => render(<StrictMode>{page}</StrictMode>);
const change = (fn: () => unknown) => act(() => void fn());

beforeEach(() => {
  shop.search = new Search('a');
  resetList();
});

describe.each([
  ['a module', OfInstance, 'text '],
  ['a prop', OfInstanceProp, ''],
  ['a function and a $derived of the component', Through, 'text '],
])('an instance from %s', (_, Page, prefix) => {
  test('a field that was not read keeps the draft, however often', () => {
    open(<Page />);
    expect(value()).toBe(`${prefix}a`);
    type('mine');
    change(() => shop.search.hits++);
    change(() => shop.search.hits++);
    expect(text('hits')).toBe('2');
    expect(value()).toBe('mine');
    type('mine too');
    change(() => shop.search.hits++);
    expect(value()).toBe('mine too');
  });

  test('a field that was read resets it, and so on', () => {
    open(<Page />);
    type('mine');
    change(() => shop.search.hits++);
    change(() => (shop.search.text = 'b'));
    expect(value()).toBe(`${prefix}b`);
    type('again');
    change(() => shop.search.hits++);
    expect(value()).toBe('again');
    change(() => (shop.search.text = 'c'));
    expect(value()).toBe(`${prefix}c`);
  });

  test('another instance resets it, also one that gives the same', () => {
    open(<Page />);
    type('mine');
    change(() => (shop.search = new Search('a')));
    expect(value()).toBe(`${prefix}a`);
    type('mine');
    change(() => shop.search.hits++);
    expect(value()).toBe('mine');
    change(() => (shop.search.text = 'z'));
    expect(value()).toBe(`${prefix}z`);
  });
});

test('through another $derived', () => {
  open(<Through />);
  type('mine', 'other');
  change(() => shop.search.hits++);
  expect(value('other')).toBe('mine');
  change(() => (shop.search.text = 'b'));
  expect(value('other')).toBe('b');
});

test('state inside the instance', () => {
  open(<OfInstanceProp />);
  type('9', 'tags');
  change(() => shop.search.hits++);
  change(() => (shop.search.tags[0] = 'b'));
  expect(value('tags')).toBe('9');
  change(() => shop.search.tags.push('c'));
  expect(value('tags')).toBe('2');
});

test('an instance that a factory made', () => {
  open(<OfFactory />);
  type('mine');
  fireEvent.click(screen.getAllByRole('button')[0]!);
  expect(value()).toBe('mine');
  click('retext');
  expect(value()).toBe('b');
});

test('an object with getters and a $state object that a factory made', () => {
  open(<OfForm />);
  type('mine');
  type('mine', 'object');
  click('touch');
  expect(text('other')).toBe('1 1');
  expect([value(), value('object')]).toEqual(['mine', 'mine']);
  click('rename');
  expect([value(), value('object')]).toEqual(['b', 'b!']);
});

describe('an item of a $state list', () => {
  const fields = ['name', 'text', 'long', 'city'];
  const typeAll = () => fields.forEach((id) => type('7', id));

  test('a field that was not read keeps the drafts', () => {
    open(<OfItem />);
    typeAll();
    change(() => (list.items[0]!.done = true));
    change(() => (list.items[0]!.id = 9));
    expect(text('done')).toBe('true');
    expect(fields.map(value)).toEqual(['7', '7', '7', '7']);
  });

  test('a field that was read resets those that read it, also when the result is the same', () => {
    open(<OfItem />);
    typeAll();
    change(() => (list.items[0]!.name = 'ink'));
    expect(fields.map(value)).toEqual(['ink', 'ink in Sofia', '3', '7']);
    typeAll();
    change(() => (list.items[0]!.done = true));
    change(() => (list.items[0]!.address.city = 'Varna'));
    expect(fields.map(value)).toEqual(['7', 'ink in Varna', '7', 'Varna']);
  });

  test('another item resets them, also one that gives the same', () => {
    open(<OfItem />);
    typeAll();
    change(() => (list.picked = 1));
    expect(fields.map(value)).toEqual(['pen', 'pen in Sofia', '3', 'Sofia']);
    typeAll();
    // The object below it is another one, with the same city.
    change(() => (list.items[1]!.address = { city: 'Sofia' }));
    expect(fields.map(value)).toEqual(['7', 'pen in Sofia', '7', 'Sofia']);
  });

  test('what is assigned after the change that would reset it stands', () => {
    open(<OfItem />);
    click('rename');
    expect(value('text')).toBe('mine after it');
    change(() => (list.items[0]!.done = true));
    expect(value('text')).toBe('mine after it');
    change(() => (list.items[0]!.name = 'cap'));
    expect(value('text')).toBe('cap in Sofia');
  });

  test('in the props object, beside an object that the parent makes each time', () => {
    open(<OfProps />);
    type('mine', 'text');
    change(() => (list.items[0]!.done = true));
    expect([text('done'), value('text')]).toEqual(['true', 'mine']);
    click('upper');
    expect(value('text')).toBe('PEN IN SOFIA');
    type('mine', 'text');
    change(() => (list.picked = 1));
    expect(value('text')).toBe('PEN IN SOFIA');
  });

  test('in an object that the component builds', () => {
    open(<OfBuilt />);
    type('mine', 'text');
    type('mine', 'whole');
    change(() => (list.items[0]!.done = true));
    expect([text('done'), value('text'), value('whole')]).toEqual(['true', 'mine', 'mine']);
    change(() => (list.items[0]!.name = 'ink'));
    expect([value('text'), value('whole')]).toEqual(['ink in Sofia', 'ink in Sofia']);
    type('mine', 'text');
    type('mine', 'whole');
    change(() => (list.picked = 1));
    expect([value('text'), value('whole')]).toEqual(['pen in Sofia', 'pen in Sofia']);
  });
});

test('a plain object that is made in each render is told by what was read of it', () => {
  open(<OfPlain />);
  type('mine');
  click('toggle');
  expect([text('done'), value()]).toEqual(['true', 'mine']);
  click('ink');
  expect(value()).toBe('ink');
});

test('a $derived that holds the instance in a closure, a Map or an object is not stale', () => {
  const view = open(<Holders />);
  change(() => shop.search.hits++);
  expect([text('map'), text('read'), text('state')]).toEqual(['1', '1', '1']);
  // What is assigned stays, and what comes after it is not stale either.
  click('assign');
  change(() => shop.search.hits++);
  expect([text('map'), text('read')]).toEqual(['none', '-1']);
  change(() => (shop.search = new Search('a')));
  change(() => shop.search.hits++);
  expect([text('map'), text('read'), text('state')]).toEqual(['1', '1', '1']);
  // An assigned object that holds it is followed as state in a plain object is.
  click('unused');
  change(() => shop.search.hits++);
  expect([text('map'), text('read'), text('state')]).toEqual(['2', '2', '2']);
  view.unmount();
});

test('an answer that is fetched again keeps the draft until the data is another', async () => {
  const answer = (title: string) => act(async () => answers.at(-1)!(title));
  open(<OfAnswer />);
  await answer('one');
  expect(value()).toBe('one');
  type('mine');
  await act(async () => void title.refetch());
  expect([text('loading'), value()]).toEqual(['true', 'mine']);
  await answer('two');
  expect([text('loading'), value()]).toEqual(['false', 'two']);
});

test('a plain array of state that a factory made', () => {
  open(<OfArray />);
  type('mine');
  click('touch');
  expect([text('count'), value()]).toEqual(['1', 'mine']);
  click('rename');
  expect(value()).toBe('z b');
});

test('the limit: an item of a list that is used through a function of the component is one value', () => {
  open(<Indirect />);
  type('mine');
  change(() => (list.items[0]!.done = true));
  expect([text('done'), value()]).toEqual(['true', 'pen in Sofia']);
});
