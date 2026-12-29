// Assigned deriveds: each draft shows what its expression gives until it is typed over.
import { $derived, $state, useFactory } from '@re-runes/react';
import { createForm, createObject, createRows, createSearch, describe, list, renameObject, renamePicked, renameRow, shop, size, title, touchObject, touchRow, type Item, type Search } from './kept-draft.rune';

function Field({ id = 'draft', value, set }: { id?: string; value: string; set: (value: string) => void }) {
  return <input data-testid={id} value={value} onChange={(e) => set(e.target.value)} />;
}

export function OfInstance() {
  const { search } = shop;
  let draft = $derived(search.label());
  return (
    <p>
      <Field value={draft} set={(value) => (draft = value)} /> <b data-testid="hits">{search.hits}</b>
    </p>
  );
}

export function OfFactory() {
  const search = useFactory(createSearch);
  let draft = $derived(search.text);
  return (
    <p>
      <Field value={draft} set={(value) => (draft = value)} />
      <button onClick={() => search.hit()}>{search.hits}</button>
      <button data-testid="retext" onClick={() => search.retext('b')} />
    </p>
  );
}

function InstanceRow({ search }: { search: Search }) {
  let draft = $derived(search.text);
  let tags = $derived(search.tags.length);
  return (
    <p>
      <Field value={draft} set={(value) => (draft = value)} /> <b data-testid="hits">{search.hits}</b>
      <Field id="tags" value={String(tags)} set={(value) => (tags = Number(value))} />
    </p>
  );
}
export const OfInstanceProp = () => <InstanceRow search={shop.search} />;

/** The instance is used through a function and another `$derived` of the component. */
export function Through() {
  const { search } = shop;
  const label = () => search.label();
  const text = $derived(search.text);
  let draft = $derived(label());
  let other = $derived(text);
  return (
    <p>
      <Field value={draft} set={(value) => (draft = value)} /> <b data-testid="hits">{search.hits}</b>
      <Field id="other" value={other} set={(value) => (other = value)} />
    </p>
  );
}

function Row({ item }: { item: Item }) {
  let name = $derived(item.name);
  let text = $derived(describe(item));
  let long = $derived(size(item));
  let city = $derived(item.address.city);
  const rename = () => {
    renamePicked('ink');
    text = 'mine after it';
  };
  return (
    <p>
      <Field id="name" value={name} set={(value) => (name = value)} />
      <Field id="text" value={text} set={(value) => (text = value)} />
      <Field id="long" value={String(long)} set={(value) => (long = Number(value))} />
      <Field id="city" value={city} set={(value) => (city = value)} />
      <button data-testid="rename" onClick={rename} />
      <b data-testid="done">{String(item.done)}</b>
    </p>
  );
}
/** The item is state in a list: render sees a frozen snapshot of it, new after each change. */
export const OfItem = () => <Row item={list.items[list.picked]!} />;

function PropsRow(props: { item: Item; options: { upper: boolean } }) {
  let text = $derived.by(() => {
    const said = describe(props.item);
    return props.options.upper ? said.toUpperCase() : said;
  });
  return (
    <p>
      <Field id="text" value={text} set={(value) => (text = value)} />
      <b data-testid="done">{String(props.item.done)}</b>
    </p>
  );
}
export function OfProps() {
  let upper = $state(false);
  const { items, picked } = list;
  return (
    <>
      <PropsRow item={items[picked]!} options={{ upper }} />
      <button data-testid="upper" onClick={() => (upper = !upper)} />
    </>
  );
}

/** What the component builds itself, with the item in it. */
export function OfBuilt() {
  const item = list.items[list.picked]!;
  const options = { item };
  let text = $derived(describe(options.item));
  let whole = $derived(((given: { item: Item }) => describe(given.item))(options));
  return (
    <p>
      <Field id="text" value={text} set={(value) => (text = value)} />
      <Field id="whole" value={whole} set={(value) => (whole = value)} />
      <b data-testid="done">{String(item.done)}</b>
    </p>
  );
}

function PlainRow({ item }: { item: { name: string; done: boolean } }) {
  let draft = $derived(item.name);
  return (
    <p>
      <Field value={draft} set={(value) => (draft = value)} /> <b data-testid="done">{String(item.done)}</b>
    </p>
  );
}
/** A plain object, made again in each render. */
export function OfPlain() {
  let done = $state(false);
  let name = $state('pen');
  return (
    <>
      <PlainRow item={{ name, done }} />
      <button data-testid="toggle" onClick={() => (done = !done)} />
      <button data-testid="ink" onClick={() => (name = 'ink')} />
    </>
  );
}

/** Deriveds that hold the instance itself, and read it only when they are asked. */
export function Holders({ given }: { given?: string }) {
  const { search } = shop;
  let map = $derived(new Map([['held', search]]));
  let read = $derived(() => search.hits);
  let state = $derived({ search, given });
  return (
    <p>
      <b data-testid="map">{map.get('held')?.hits ?? 'none'}</b>
      <b data-testid="read">{read()}</b>
      <b data-testid="state">{state.search.hits}</b>
      <button
        data-testid="assign"
        onClick={() => {
          map = new Map();
          read = () => -1;
        }}
      />
      <button data-testid="unused" onClick={() => (state = { search, given: 'x' })} />
    </p>
  );
}

export function OfForm() {
  const form = useFactory(createForm);
  const object = useFactory(createObject);
  let draft = $derived(form.name);
  let ofObject = $derived(`${object.name}!`);
  return (
    <p>
      <Field value={draft} set={(value) => (draft = value)} />
      <Field id="object" value={ofObject} set={(value) => (ofObject = value)} />
      <b data-testid="other">{`${form.other} ${object.other}`}</b>
      <button data-testid="touch" onClick={() => (form.touch(), touchObject(object))} />
      <button data-testid="rename" onClick={() => (form.rename('b'), renameObject(object, 'b'))} />
    </p>
  );
}

/** `current`, `loading` and `error` change together, so what is typed over needs a `$derived` of the data alone. */
export function OfAnswer() {
  const answer = $derived(title.current?.title ?? '');
  let draft = $derived(answer);
  return (
    <p>
      <Field value={draft} set={(value) => (draft = value)} /> <b data-testid="loading">{String(title.loading)}</b>
    </p>
  );
}

/** A plain array of state that a factory made, and an item that is used through a function: not told apart. */
export function OfArray() {
  const rows = useFactory(createRows);
  let draft = $derived(rows.map((row) => row.name).join(' '));
  return (
    <p>
      <Field value={draft} set={(value) => (draft = value)} />
      <b data-testid="count">{rows[0]!.count}</b>
      <button data-testid="touch" onClick={() => touchRow(rows)} />
      <button data-testid="rename" onClick={() => renameRow(rows, 'z')} />
    </p>
  );
}

function IndirectRow({ item }: { item: Item }) {
  const said = () => describe(item);
  let draft = $derived(said());
  return (
    <p>
      <Field value={draft} set={(value) => (draft = value)} /> <b data-testid="done">{String(item.done)}</b>
    </p>
  );
}
export const Indirect = () => <IndirectRow item={list.items[list.picked]!} />;
