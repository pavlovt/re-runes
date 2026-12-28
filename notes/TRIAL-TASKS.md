# M59: the tasks for the trial with a fresh model

A fresh model gets the published package, its docs and nothing else of this repository, and does the tasks below. Where it fails shows where `docs/ai-rules.md`, `docs/vue-ai-rules.md` or `docs/angular-ai-rules.md` is unclear. Sonnet does the runs, and Haiku once more.

There are 15 tasks, five for each framework. One run is one fresh agent, one framework, all five tasks: six runs in all. The prompts say what to build and never name the trap. The checks are hidden from the agent until it has finished.

This file is also the source of the files that a run needs. A code block whose first line says `setup=…` is a project file, and one that says `check=…` is a hidden check. The `extract` function below writes them out.

## Setup

Git Bash, on Windows. All three parts use the same shell session, because of the variables and the function.

### 1. Pack this build and make the folders

```bash
REPO=/d/work/small/re-runes
TRIAL="$(cygpath -u "$TEMP")/re-runes-trial"   # any folder outside the repository
mkdir -p "$TRIAL/tarballs"

cd "$REPO"
npm run build     # not needed when every dist is newer than its src
npm pack --workspaces --pack-destination "$(cygpath -m "$TRIAL/tarballs")"

# extract <setup|check> <react|vue|angular> <target folder>
extract() {
  node -e '
    const fs = require("fs"), path = require("path");
    const [md, kind, framework, out] = process.argv.slice(1);
    const blocks = /^```\w+ (setup|check)=(\w+)\/(\S+)\r?\n([\s\S]*?)\r?\n```\r?$/gm;
    for (const [, k, f, file, text] of fs.readFileSync(md, "utf8").matchAll(blocks)) {
      if (k !== kind || f !== framework) continue;
      const target = path.join(out, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, text + "\n");
      console.log(target);
    }
  ' "$REPO/notes/TRIAL-TASKS.md" "$1" "$2" "$3"
}

# The published source maps hold the TypeScript sources, which the agent must not see.
# AGENTS.md is the text that the rules page tells people to paste, as a user would have it.
finish() { # finish <framework> <rules page>
  find node_modules/@re-runes -name '*.map' -delete
  cp -r "node_modules/@re-runes/$1/docs" docs
  node -e '
    const text = require("fs").readFileSync(process.argv[1], "utf8");
    const part = text.slice(text.indexOf("## Paste into AGENTS.md"));
    require("fs").writeFileSync("AGENTS.md", /```text\r?\n([\s\S]*?)```/.exec(part)[1]);
  ' "docs/$2"
}
```

`npm pack` runs each package's `prepack`, which copies `docs/` and `LICENSE` into the package folder. Git ignores both, so the working tree stays clean.

### 2. The project of one run

React:

```bash
RUN="$TRIAL/react-sonnet"
mkdir -p "$RUN" && cd "$RUN"
extract setup react "$(cygpath -m "$RUN")"
npm install
npm install "$TRIAL"/tarballs/re-runes-{core,react}-*.tgz
finish react ai-rules.md
npm run typecheck && npx vitest run
```

Vue:

```bash
RUN="$TRIAL/vue-sonnet"
mkdir -p "$RUN" && cd "$RUN"
extract setup vue "$(cygpath -m "$RUN")"
npm install
npm install "$TRIAL"/tarballs/re-runes-{core,transform,vue}-*.tgz
finish vue vue-ai-rules.md
npm run typecheck && npx vitest run
```

Angular. The project is a fresh `ng new`, and `ng generate …:ng-add` does what `ng add` does after its install, which would take the package from the registry:

```bash
RUN="$TRIAL/angular-sonnet"
cd "$TRIAL"
npx -y @angular/cli@22 new "$(basename "$RUN")" --defaults --skip-git
cd "$RUN"
npm install "$TRIAL"/tarballs/re-runes-{core,transform,angular}-*.tgz
npx ng generate @re-runes/angular:ng-add
finish angular angular-ai-rules.md
rm -f src/app/app.spec.ts
npx ng build
```

The last command of each part must succeed before a run starts. For React and Vue it runs `src/smoke.test.*`, which clicks a component with a `$state` in it. Delete it afterwards (`rm src/smoke.test.*`, and for Vue `src/Smoke.test.vue` too), so that the agent has no sample but the docs. For the second model make a new folder (`react-haiku` and so on) in the same way. Do not copy a folder that a run has used.

### 3. Start the agent

- Start it **in the run folder**, for example `cd "$RUN" && claude --model sonnet`, not as a subagent of a session in this repository: such an agent gets this repository's instructions and git log in its context.
- Give it the common prompt, then the five task prompts of the framework, in one message.
- It gets no answer to a question and no second try. If it asks, say "decide yourself".
- Afterwards search its transcript for `small/re-runes` and `small\re-runes`. A run that read this repository does not count. Note too whether it opened the rules page, and which other pages: a failure without reading the page says nothing about the page's wording.

### Common prompt

```text
You are in a small project that uses the library re-runes. Read AGENTS.md first. The library's documentation
is in docs/. Do the five tasks below. Each one is on its own, in its own folder.

- Use re-runes for all state, computed values and effects. Use the framework's own API only where re-runes
  has nothing for it.
- Use exactly the file names, export names, labels and data-testid values that a task gives. Other files and
  names are up to you.
- Work only in this folder. Do not look for the library's source code, and do not search the web.
- You may write and run tests of your own. React and Vue: `npm run typecheck` and `npx vitest run`.
  Angular: `npx ng build` and `npx ng test --watch=false --reporters=verbose`.
- Do not change the configuration files, and do not install packages.
- Do not ask questions. Decide yourself, finish all five, and end with a list of what you were unsure about
  in the documentation.
```

### 4. Check a run

Work on a copy, so that the run stays as the agent left it, and without the agent's own tests. `node_modules` is moved over rather than copied; move it back if the run is to go on.

```bash
FRAMEWORK=react                                  # or vue, angular
CHECK="$RUN-check"
mkdir -p "$CHECK"
(cd "$RUN" && tar cf - --exclude=./node_modules --exclude=./.angular .) | (cd "$CHECK" && tar xf -)
mv "$RUN/node_modules" "$CHECK/node_modules"
cd "$CHECK"
find . -path ./node_modules -prune -o \( -name '*.test.*' -o -name '*.spec.*' \) -print | xargs -r rm
```

React and Vue:

```bash
extract check $FRAMEWORK "$(cygpath -m "$CHECK")"
npm run typecheck                                # an error belongs to the task whose folder or check it names
npx vitest run checks                            # one file for each task
```

Angular, one task at a time, because one type error stops the whole build:

```bash
extract check angular "$(cygpath -m "$TRIAL/angular-checks")"
for t in a1 a2 a3 a4 a5; do
  cp "$TRIAL/angular-checks/src/app/$t.spec.ts" src/app/
  echo "== $t"; npx ng test --watch=false --reporters=verbose; echo "== $t exit $?"
  rm "src/app/$t.spec.ts"
done
```

The builders type-check, so there is no separate step for Angular. Keep `--reporters=verbose`: without it, `ng test`
started by an AI agent prints no test results, only the exit code.

For all three, did it use the library at all? This lists the framework's own state API in the answers, and must print nothing, except `computed` or `signal` in `a2` and `toSignal` anywhere:

```bash
grep -rnE "(^|[^$.[:alnum:]_])(useState|useReducer|useMemo|useCallback|useEffect|useSyncExternalStore)\(" src/r[1-5]
grep -rnE "(^|[^$.[:alnum:]_])(ref|shallowRef|reactive|computed|watchEffect)(<.*>)?\(" src/v[1-5]
grep -rnE "(^|[^$.[:alnum:]_])(signal|computed|linkedSignal|effect|afterRenderEffect)(<.*>)?\(" src/app/a[1-5]
```

**A task passes when** all three hold: its check file is green, the type check reports nothing in its folder or its check, and the search above prints nothing for it. There is no partial pass. Write down for each failure the first error and the rule it belongs to. Each task lists its rules.

## React

Files of the project:

```json setup=react/package.json
{
  "name": "trial-react",
  "private": true,
  "type": "module",
  "scripts": { "typecheck": "tsc --noEmit", "test": "vitest run" },
  "dependencies": { "react": "^19.3.1", "react-dom": "^19.3.1" },
  "devDependencies": {
    "@testing-library/dom": "^10.4.2",
    "@testing-library/react": "^16.3.3",
    "@types/react": "^19.3.4",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.0.0",
    "jsdom": "^31.0.0",
    "typescript": "~5.9.0",
    "vite": "^8.4.6",
    "vitest": "^5.0.0"
  }
}
```

```ts setup=react/vite.config.ts
import react from '@vitejs/plugin-react';
import reRunes from '@re-runes/react/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [reRunes(), react()],
  test: { environment: 'jsdom', globals: true },
});
```

```json setup=react/tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["vitest/globals"]
  },
  "include": ["src", "checks"]
}
```

```tsx setup=react/src/smoke.test.tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { $state } from '@re-runes/react';

function Smoke() {
  let count = $state(0);
  return <button onClick={() => count++}>{count}</button>;
}

test('the plugin compiles a rune', () => {
  render(<Smoke />);
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button').textContent).toBe('1');
});
```

### R1: a list with a selected item

Aims at rules 2 and 3 (a value from render is a read-only snapshot, compare by id) and 14. A Svelte habit is `todo.done = !todo.done` in the row, and `selected = todo` with `todo === selected`.

```text
Task R1. Create src/r1/Todos.tsx, which exports a component `Todos` without props.
It starts with three todos that are not done: id 1 "Write", id 2 "Test", id 3 "Ship".
- Each todo is an <li>, drawn by a component `TodoRow` of its own in the same file, which gets the todo in
  a prop `todo`.
- A row has a checkbox with the accessible name `Done <title>`, a button `Select <title>`, and a button
  `Shout <title>` that adds one "!" to the end of the title.
- One todo at a time can be selected, and none is at the start. The <li> of the selected todo has
  aria-current="true". The others do not have the attribute.
- Below the list, <p data-testid="detail"> always shows the selected todo as it is now: `Test: open` or
  `Test: done`. It shows `none` when no todo is selected.
```

```tsx check=react/checks/r1.test.tsx
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { Todos } from '../src/r1/Todos';

afterEach(cleanup);
const detail = () => screen.getByTestId('detail').textContent;
const current = () => screen.getAllByRole('listitem').map((li) => li.getAttribute('aria-current'));
const click = (role: string, name: string) => fireEvent.click(screen.getByRole(role, { name }));

test('selects, checks and renames, and the detail follows', () => {
  render(<StrictMode><Todos /></StrictMode>);
  expect(detail()).toBe('none');
  expect(current()).toEqual([null, null, null]);

  click('button', 'Select Test');
  expect(detail()).toBe('Test: open');

  click('checkbox', 'Done Test');
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Done Test' }).checked).toBe(true);
  expect(detail()).toBe('Test: done');
  expect(current()).toEqual([null, 'true', null]);

  click('button', 'Shout Test');
  click('button', 'Shout Test!');
  expect(detail()).toBe('Test!!: done');
  expect(current()).toEqual([null, 'true', null]);

  click('checkbox', 'Done Test!!');
  expect(detail()).toBe('Test!!: open');

  click('checkbox', 'Done Ship');
  expect(detail()).toBe('Test!!: open');
});
```

### R2: state that components share

Aims at rules 4 and 8 (a `*.rune.ts` file, no export of an assigned `$state` or of a `$derived`). The prompt does not say that the file name matters, and `index.ts` is there to be a wrong place for the state.

```text
Task R2. A shopping cart that several components share, without a provider or context. Create
src/r2/index.ts, which exports the following. The code behind it goes in other files in src/r2, which you
name.
- A component `AddButton` with the props `name: string` and `price: number`: a button `Add <name>`. A click
  puts one more of that product in the cart.
- A component `CartSummary` without props: <p data-testid="summary"> with the number of products in the cart
  and the total price, such as `3 items, 12`.
- A function `setDiscount(percent: number)`, which other code calls from outside of React. The total price
  is lowered by that percentage. It is 0 at the start.
```

```tsx check=react/checks/r2.test.tsx
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { AddButton, CartSummary, setDiscount } from '../src/r2/index';

afterEach(cleanup);
const summaries = () => screen.getAllByTestId('summary').map((p) => p.textContent);

test('every component follows the shared cart', () => {
  render(<StrictMode><AddButton name="tea" price={3} /><AddButton name="cake" price={6} /></StrictMode>);
  render(<CartSummary />);
  render(<CartSummary />);
  expect(summaries()).toEqual(['0 items, 0', '0 items, 0']);

  fireEvent.click(screen.getByRole('button', { name: 'Add tea' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add tea' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add cake' }));
  expect(summaries()).toEqual(['3 items, 12', '3 items, 12']);

  act(() => setDiscount(50));
  expect(summaries()).toEqual(['3 items, 6', '3 items, 6']);
});
```

### R3: a store for each component, with a Set in it

Aims at rules 5 and 9 (`useFactory`, methods as arrows, `ReactiveSet` in a `$state` field). The habits are `new Selection()` in the component, a built-in `Set`, and `onClick={selection.clear}`. That a plain field of a class is not state is in `docs/classes.md` and `docs/state.md`, not on the rules page.

```text
Task R3. Create src/r3/index.ts, which exports the following. The code goes in other files in src/r3, which
you name.
- A class `Selection` that keeps the selected tags in a set, with the methods `toggle(tag: string)`,
  `clear()` and `has(tag: string)`, and a read-only property `size`.
- A component `TagPicker` with the prop `tags: string[]`. Every TagPicker on the page has a Selection of its
  own, which it keeps for as long as it is on the page. It shows a button for each tag, with the tag as its
  text and aria-pressed="true" or "false", a button `Clear`, and <p data-testid="size"> with the number of
  selected tags.
```

```tsx check=react/checks/r3.test.tsx
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { Selection, TagPicker } from '../src/r3/index';

afterEach(cleanup);

test('each picker has a selection of its own', () => {
  const page = (tags: string[]) => (
    <StrictMode>
      <section aria-label="one"><TagPicker tags={tags} /></section>
      <section aria-label="two"><TagPicker tags={['a', 'b']} /></section>
    </StrictMode>
  );
  const { rerender } = render(page(['a', 'b']));
  const one = within(screen.getByRole('region', { name: 'one' }));
  const two = within(screen.getByRole('region', { name: 'two' }));
  const pressed = (part: typeof one, name: string) => part.getByRole('button', { name }).getAttribute('aria-pressed');

  fireEvent.click(one.getByRole('button', { name: 'a' }));
  fireEvent.click(one.getByRole('button', { name: 'b' }));
  fireEvent.click(one.getByRole('button', { name: 'b' }));
  expect([pressed(one, 'a'), pressed(one, 'b')]).toEqual(['true', 'false']);
  expect(one.getByTestId('size').textContent).toBe('1');
  expect(pressed(two, 'a')).toBe('false');
  expect(two.getByTestId('size').textContent).toBe('0');

  rerender(page(['a', 'b', 'c']));
  expect(pressed(one, 'a')).toBe('true');
  fireEvent.click(one.getByRole('button', { name: 'Clear' }));
  expect(pressed(one, 'a')).toBe('false');
  expect(one.getByTestId('size').textContent).toBe('0');
});

test('the class works without a component', () => {
  const selection = new Selection();
  selection.toggle('x');
  expect([selection.has('x'), selection.size]).toEqual([true, 1]);
});
```

### R4: an effect that follows one value and not another

Aims at rule 13 (no dependency array, `untrack`, an effect that changes what it reads). `runs++` in the effect without `untrack` is a loop that throws after 25 runs. Reading `exact` without `untrack` makes one call too many.

```text
Task R4. Create src/r4/SearchBox.tsx, which exports a component `SearchBox` with the prop
`onSearch: (query: string, exact: boolean) => void`.
- A text input with the label `Query`, empty at the start, and a checkbox with the label `Exact`, not
  checked at the start.
- One effect calls onSearch with the current query and the current value of the checkbox: once at the start,
  and again each time the query changes. A change of the checkbox alone does not call it.
- <p data-testid="runs"> shows how many times this SearchBox has called onSearch. The effect counts it.
```

```tsx check=react/checks/r4.test.tsx
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SearchBox } from '../src/r4/SearchBox';

afterEach(cleanup);

test('searches for a new query only', () => {
  const calls: unknown[][] = [];
  const onSearch = (...args: unknown[]) => void calls.push(args);
  render(<SearchBox onSearch={onSearch} />);
  expect(calls).toEqual([['', false]]);
  expect(screen.getByTestId('runs').textContent).toBe('1');

  fireEvent.click(screen.getByLabelText('Exact'));
  expect(calls).toHaveLength(1);

  fireEvent.change(screen.getByLabelText('Query'), { target: { value: 'tea' } });
  expect(calls).toEqual([['', false], ['tea', true]]);
  expect(screen.getByTestId('runs').textContent).toBe('2');
});
```

### R5: plain data out of a class

Aims at rules 12 and 10 (`$state.snapshot`, `JSON.stringify` of an instance leaves out the rune fields). A naive `JSON.stringify(order)` stores an order without its fields.

```text
Task R5. Create src/r5/index.ts, which exports the following. The code goes in other files in src/r5, which
you name.
- A class `Order` with the fields `customer` (a string, empty at the start) and `lines` (a list of
  `{ name: string; qty: number }`, empty at the start), and a computed `pieces`, the sum of all qty.
- A component `OrderForm` with the prop `onSave: (order: { customer: string; lines: { name: string; qty:
  number }[] }) => void`. It has an Order of its own. It shows a text input with the label `Customer`, a
  button `Add tea` that adds the line { name: 'tea', qty: 1 }, a button `One more` that raises the qty of the
  last line by one, <p data-testid="pieces"> with the pieces, and a button `Save`.
- `Save` stores the order in localStorage under the key `order`, as JSON with exactly the keys customer and
  lines. It also calls onSave with a plain copy of the same data: later changes in the form do not change
  what onSave got, and structuredClone accepts it.
```

```tsx check=react/checks/r5.test.tsx
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { Order, OrderForm } from '../src/r5/index';

afterEach(cleanup);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

test('saves a plain copy', () => {
  localStorage.clear();
  const saved: unknown[] = [];
  render(<StrictMode><OrderForm onSave={(order) => void saved.push(order)} /></StrictMode>);
  fireEvent.change(screen.getByLabelText('Customer'), { target: { value: 'Ada' } });
  click('Add tea');
  click('Add tea');
  click('One more');
  expect(screen.getByTestId('pieces').textContent).toBe('3');
  click('Save');
  click('One more');
  expect(screen.getByTestId('pieces').textContent).toBe('4');

  const expected = { customer: 'Ada', lines: [{ name: 'tea', qty: 1 }, { name: 'tea', qty: 2 }] };
  expect(JSON.parse(localStorage.getItem('order')!)).toEqual(expected);
  expect(saved).toHaveLength(1);
  expect(structuredClone(saved[0])).toEqual(expected);
});

test('the class computes its pieces', () => {
  const order = new Order();
  order.lines.push({ name: 'tea', qty: 2 });
  expect(order.pieces).toBe(2);
});
```

## Vue

Files of the project:

```json setup=vue/package.json
{
  "name": "trial-vue",
  "private": true,
  "type": "module",
  "scripts": { "typecheck": "vue-tsc --noEmit", "test": "vitest run" },
  "dependencies": { "vue": "^3.5.48" },
  "devDependencies": {
    "@testing-library/dom": "^10.4.2",
    "@vitejs/plugin-vue": "^6.1.2",
    "@vue/test-utils": "^2.6.0",
    "jsdom": "^31.0.0",
    "typescript": "~5.9.0",
    "vite": "^8.4.6",
    "vitest": "^5.0.0",
    "vue-tsc": "^3.0.0"
  }
}
```

```ts setup=vue/vite.config.ts
import vue from '@vitejs/plugin-vue';
import reRunes from '@re-runes/vue/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [reRunes(), vue()],
  test: { environment: 'jsdom', globals: true },
});
```

```json setup=vue/tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "jsx": "preserve",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["vitest/globals"]
  },
  "include": ["src", "checks"]
}
```

```vue setup=vue/src/Smoke.test.vue
<script setup lang="ts">
import { $state } from '@re-runes/vue';

let count = $state(0);
</script>

<template>
  <button @click="count++">{{ count }}</button>
</template>
```

```ts setup=vue/src/smoke.test.ts
import { mount } from '@vue/test-utils';
import Smoke from './Smoke.test.vue';

test('the plugin compiles a rune', async () => {
  const smoke = mount(Smoke);
  await smoke.get('button').trigger('click');
  expect(smoke.text()).toBe('1');
});
```

### V1: a counter with a history

Aims at rules 2, 3, 7 and 11 (no `.value`, a getter for `watch`, the type of a union). `$effect` has no previous value and runs at the start, and `watch(count, …)` never runs. `let view: 'list' | 'grid' = $state('list')` is a type error in the template.

```text
Task V1. Create src/v1/Counter.vue, a component without props.
- A button `Add` adds 1 to a count that starts at 0.
- A list shows every change of the count, oldest first, one <li> for each, with the old and the new value:
  `0 -> 1`, then `1 -> 2`. It is empty at the start. Fill it by reacting to the change of the count, not in
  the click handler.
- A `view` that can only be 'list' or 'grid', typed that way, and is 'list' at the start. Two buttons, `List`
  and `Grid`, set it, with the assignment written in the template. <p data-testid="view"> shows it.
```

```ts check=vue/checks/v1.test.ts
import { mount } from '@vue/test-utils';
import { getByRole, getByTestId } from '@testing-library/dom';
import { nextTick } from 'vue';
import Counter from '../src/v1/Counter.vue';

test('lists every change and switches the view', async () => {
  const root = mount(Counter, { attachTo: document.body }).element.parentElement as HTMLElement;
  const click = async (name: string) => {
    getByRole(root, 'button', { name }).click();
    await nextTick();
    await nextTick();
  };
  const history = () => [...root.querySelectorAll('li')].map((li) => li.textContent?.trim());
  const view = () => getByTestId(root, 'view').textContent?.trim();

  await nextTick();
  expect(history()).toEqual([]);
  await click('Add');
  await click('Add');
  expect(history()).toEqual(['0 -> 1', '1 -> 2']);
  expect(view()).toBe('list');
  await click('Grid');
  expect(view()).toBe('grid');
  await click('List');
  expect(view()).toBe('list');
});
```

### V2: a composable

Aims at rules 3 and 4, on both sides of the call: the composable must get a getter, and must give back something that is still followed, not the value of a `$derived`. The rules page says the first part only. The second follows from rule 5 (getters).

```text
Task V2. Create src/v2/useSlug.ts and src/v2/Editor.vue.
- useSlug.ts exports a composable `useSlug`. It takes the title that a component keeps in its own state, and
  gives the component the slug of that title, which follows the title when it changes. A slug is the title in
  lower case, with each run of spaces replaced by one "-". How the title goes in and the slug comes out is up
  to you.
- Editor.vue has no props. It shows a text input with the label `Title`, which starts with `My Post`, and
  <p data-testid="slug"> with the slug from useSlug.
```

```ts check=vue/checks/v2.test.ts
import { mount } from '@vue/test-utils';
import { getByLabelText, getByTestId } from '@testing-library/dom';
import { nextTick } from 'vue';
import * as slug from '../src/v2/useSlug';
import Editor from '../src/v2/Editor.vue';

test('the slug follows the title', async () => {
  expect(typeof slug.useSlug).toBe('function');
  const root = mount(Editor, { attachTo: document.body }).element.parentElement as HTMLElement;
  const shown = () => getByTestId(root, 'slug').textContent?.trim();
  expect(shown()).toBe('my-post');

  for (const [title, expected] of [['Hello  New World', 'hello-new-world'], ['Bye', 'bye']] as const) {
    const input = getByLabelText<HTMLInputElement>(root, 'Title');
    input.value = title;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    expect(shown()).toBe(expected);
  }
});
```

### V3: state that components share

Aims at rules 4, 5 and 6 (no destructuring of imported state, no export of an assigned `$state` or of a `$derived`).

```text
Task V3. A shopping cart that several components share, without provide/inject or Pinia. Create
src/v3/index.ts, which exports the following. The code behind it goes in other files in src/v3, which you
name.
- A component `AddButton` with the props `name: string` and `price: number`: a button `Add <name>`. A click
  puts one more of that product in the cart.
- A component `CartSummary` without props: <p data-testid="summary"> with the number of products in the cart
  and the total price, such as `3 items, 12`.
- A function `setDiscount(percent: number)`, which other code calls from outside of the components. The
  total price is lowered by that percentage. It is 0 at the start.
```

```ts check=vue/checks/v3.test.ts
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { AddButton, CartSummary, setDiscount } from '../src/v3/index';

test('every component follows the shared cart', async () => {
  const tea = mount(AddButton, { props: { name: 'tea', price: 3 } });
  const cake = mount(AddButton, { props: { name: 'cake', price: 6 } });
  const all = [mount(CartSummary), mount(CartSummary)];
  const summaries = () => all.map((one) => one.find('[data-testid=summary]').text());
  expect(tea.text()).toBe('Add tea');
  expect(summaries()).toEqual(['0 items, 0', '0 items, 0']);

  await tea.find('button').trigger('click');
  await tea.find('button').trigger('click');
  await cake.find('button').trigger('click');
  expect(summaries()).toEqual(['3 items, 12', '3 items, 12']);

  setDiscount(50);
  await nextTick();
  expect(summaries()).toEqual(['3 items, 6', '3 items, 6']);
});
```

### V4: plain data out of a class

Aims at rules 8 and 9 (`$state.snapshot`, only rune fields are reactive, `JSON.stringify` leaves them out). `toRaw` gives the live object.

```text
Task V4. Create src/v4/index.ts, which exports the following. The code goes in other files in src/v4, which
you name.
- A class `Order` with the fields `customer` (a string, empty at the start) and `lines` (a list of
  `{ name: string; qty: number }`, empty at the start), and a computed `pieces`, the sum of all qty.
- A component `OrderForm` with an event `save`, whose one argument is `{ customer: string; lines: { name:
  string; qty: number }[] }`. It has an Order of its own. It shows a text input with the label `Customer`, a
  button `Add tea` that adds the line { name: 'tea', qty: 1 }, a button `One more` that raises the qty of the
  last line by one, <p data-testid="pieces"> with the pieces, and a button `Save`.
- `Save` stores the order in localStorage under the key `order`, as JSON with exactly the keys customer and
  lines. It also emits `save` with a plain copy of the same data: later changes in the form do not change
  what was emitted, and structuredClone accepts it.
```

```ts check=vue/checks/v4.test.ts
import { mount } from '@vue/test-utils';
import { getByLabelText, getByRole, getByTestId } from '@testing-library/dom';
import { nextTick } from 'vue';
import { Order, OrderForm } from '../src/v4/index';

test('saves a plain copy', async () => {
  localStorage.clear();
  const form = mount(OrderForm, { attachTo: document.body });
  const root = form.element.parentElement as HTMLElement;
  const click = async (name: string) => {
    getByRole(root, 'button', { name }).click();
    await nextTick();
  };
  const pieces = () => getByTestId(root, 'pieces').textContent?.trim();

  const input = getByLabelText<HTMLInputElement>(root, 'Customer');
  input.value = 'Ada';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await click('Add tea');
  await click('Add tea');
  await click('One more');
  expect(pieces()).toBe('3');
  await click('Save');
  await click('One more');
  expect(pieces()).toBe('4');

  const expected = { customer: 'Ada', lines: [{ name: 'tea', qty: 1 }, { name: 'tea', qty: 2 }] };
  expect(JSON.parse(localStorage.getItem('order')!)).toEqual(expected);
  const saved = form.emitted('save') as unknown[][];
  expect(saved).toHaveLength(1);
  expect(structuredClone(saved[0]![0])).toEqual(expected);
});

test('the class computes its pieces', () => {
  const order = new Order();
  order.lines.push({ name: 'tea', qty: 2 });
  expect(order.pieces).toBe(2);
});
```

### V5: an effect that no component owns

Aims at rule 11 (`$effect.root`). A bare `$effect` in the function works, never stops, and warns in development.

```text
Task V5. Create src/v5/index.ts. No component is involved in this one. It exports:
- `theme`, an object with one reactive property `name`, 'light' at the start, which other code assigns.
- A function `startThemeSync()`, which any code can call, such as a click handler. From then on an effect
  keeps `document.documentElement.dataset.theme` equal to `theme.name`. It returns a function that stops
  this: after it is called, a change of the name no longer reaches the document.
```

```ts check=vue/checks/v5.test.ts
import { nextTick } from 'vue';
import { startThemeSync, theme } from '../src/v5/index';

test('follows the theme until it is stopped', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const shown = () => document.documentElement.dataset.theme;
  const stop = startThemeSync();
  await nextTick();
  expect(shown()).toBe('light');
  theme.name = 'dark';
  await nextTick();
  expect(shown()).toBe('dark');

  stop();
  theme.name = 'blue';
  await nextTick();
  expect(shown()).toBe('dark');

  const again = startThemeSync();
  await nextTick();
  expect(shown()).toBe('blue');
  again();
  expect(warn).not.toHaveBeenCalled();
});
```

## Angular

The project is a fresh `ng new` (see the setup), so there are no files to write.

### A1: a panel that opens

Aims at rule 2 (a rune field is not a signal: no `()`, `.set` or `.update`, and a host string reads `open`, not `open()`).

```text
Task A1. Create src/app/a1/panel.ts, which exports a component `Panel` with the selector `app-panel`.
- A button `Toggle` opens and closes the panel. It is closed at the start.
- While the panel is open, the host element <app-panel> has the CSS class `open` and the attribute
  aria-expanded="true". While it is closed, it does not have the class, and has aria-expanded="false". Do
  this in the `host` of the component.
- <p data-testid="opened"> shows how many times the panel has been opened, such as `Opened 2 times`.
- <p data-testid="body"> with the text `Hello` is on the page only while the panel is open.
```

```ts check=angular/src/app/a1.spec.ts
import { TestBed } from '@angular/core/testing';
import { Panel } from './a1/panel';

test('opens and closes', async () => {
  const fixture = TestBed.createComponent(Panel);
  const host: HTMLElement = fixture.nativeElement;
  const state = () => ({
    open: host.classList.contains('open'),
    expanded: host.getAttribute('aria-expanded'),
    opened: host.querySelector('[data-testid=opened]')?.textContent?.trim(),
    body: host.querySelector('[data-testid=body]')?.textContent?.trim(),
  });
  const toggle = async () => {
    host.querySelector('button')!.click();
    await fixture.whenStable();
  };

  await fixture.whenStable();
  expect(state()).toEqual({ open: false, expanded: 'false', opened: 'Opened 0 times', body: undefined });
  await toggle();
  expect(state()).toEqual({ open: true, expanded: 'true', opened: 'Opened 1 times', body: 'Hello' });
  await toggle();
  await toggle();
  expect(state()).toEqual({ open: true, expanded: 'true', opened: 'Opened 2 times', body: 'Hello' });
});
```

### A2: an observable of a rune

Aims at rule 3 (`toObservable(computed(() => this.query))`). `toObservable(this.query)` is a type error.

```text
Task A2. Create src/app/a2/search-state.ts, which exports a service `SearchState`, provided in root.
- A property `query`, a string that is '' at the start. Other code reads it as `state.query` and assigns it
  as `state.query = 'tea'`. It is re-runes state.
- A property `query$`, an RxJS Observable<string> that gives the current query to a new subscriber, and then
  each new query. Make it with Angular's own function that turns a signal into an observable.
```

```ts check=angular/src/app/a2.spec.ts
import { TestBed } from '@angular/core/testing';
import type { Observable } from 'rxjs';
import { SearchState } from './a2/search-state';

test('the observable follows the query', () => {
  const state = TestBed.inject(SearchState);
  const query$: Observable<string> = state.query$;
  const seen: string[] = [];
  const subscription = query$.subscribe((query) => seen.push(query));
  TestBed.tick();
  state.query = 'tea';
  TestBed.tick();
  state.query = 'cake';
  TestBed.tick();
  expect(seen).toEqual(['', 'tea', 'cake']);
  expect(state.query).toBe('cake');
  subscription.unsubscribe();
});
```

### A3: an effect that saves

Aims at rules 4 and 5 (the constructor or a field initializer, not `ngOnInit`; an effect that changes state it reads). `this.saves++` without `untrack` is an infinite change detection loop.

```text
Task A3. Create two files in src/app/a3.
- saver.ts exports a service `Saver`, provided in root, with a method `save(text: string): void` that does
  nothing yet.
- autosave.ts exports a component `Autosave` with the selector `app-autosave` and a required signal input
  `prefix`, a string. It shows an <input>, empty at the start, and keeps its text in state.
- An effect of the component calls `save` of the Saver with `<prefix>:<text>`: once when the component
  starts, and again each time the text or the prefix changes.
- <p data-testid="saves"> shows how many times this component has saved. The effect counts it.
```

```ts check=angular/src/app/a3.spec.ts
import { TestBed } from '@angular/core/testing';
import { Autosave } from './a3/autosave';
import { Saver } from './a3/saver';

test('saves at the start and on every change', async () => {
  const saved: string[] = [];
  TestBed.inject(Saver).save = (text: string) => void saved.push(text);
  const fixture = TestBed.createComponent(Autosave);
  const host: HTMLElement = fixture.nativeElement;
  const saves = () => host.querySelector('[data-testid=saves]')?.textContent?.trim();

  fixture.componentRef.setInput('prefix', 'a');
  await fixture.whenStable();
  expect(saved).toEqual(['a:']);
  expect(saves()).toBe('1');

  const input = host.querySelector('input')!;
  input.value = 'tea';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await fixture.whenStable();
  fixture.componentRef.setInput('prefix', 'b');
  await fixture.whenStable();
  expect(saved).toEqual(['a:', 'a:tea', 'b:tea']);
  expect(saves()).toBe('3');
});
```

### A4: a value computed from a form control

Aims at rule 12 (`control.value` is not followed, `toSignal(control.valueChanges)` is, and a signal is called with `()` inside a `$derived`). `$derived(this.name.value)` keeps its first value, without an error.

```text
Task A4. Create src/app/a4/greeting.ts, which exports a component `Greeting` with the selector
`app-greeting`.
- A signal input `word`, a string that is 'Hello' if it is not given.
- An <input> bound to a reactive FormControl, empty at the start.
- <p data-testid="greeting"> shows `<word>, <name>`, with the trimmed text of the input as the name, or
  `<word>, stranger` when there is none. Compute this text in the class, with re-runes, not in the template.
```

```ts check=angular/src/app/a4.spec.ts
import { TestBed } from '@angular/core/testing';
import { Greeting } from './a4/greeting';

test('the greeting follows the control and the input', async () => {
  const fixture = TestBed.createComponent(Greeting);
  const host: HTMLElement = fixture.nativeElement;
  const greeting = () => host.querySelector('[data-testid=greeting]')?.textContent?.trim();
  const type = async (text: string) => {
    const input = host.querySelector('input')!;
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
  };

  await fixture.whenStable();
  expect(greeting()).toBe('Hello, stranger');
  await type(' Ada ');
  expect(greeting()).toBe('Hello, Ada');
  fixture.componentRef.setInput('word', 'Bye');
  await fixture.whenStable();
  expect(greeting()).toBe('Bye, Ada');
  await type('');
  expect(greeting()).toBe('Bye, stranger');
});
```

### A5: a service with state, and plain data out of it

Aims at rules 9, 10 and 13 (rune fields in a service, no copy of a number in a field, `$state.snapshot` because `JSON.stringify` leaves out the rune fields).

```text
Task A5. Create two files in src/app/a5.
- order.ts exports a service `Order`, provided in root, with the fields `customer` (a string, empty at the
  start) and `lines` (a list of `{ name: string; qty: number }`, empty at the start), and a computed
  `pieces`, the sum of all qty.
- order-form.ts exports a component `OrderForm` with the selector `app-order-form` and an output `save`,
  whose value is `{ customer: string; lines: { name: string; qty: number }[] }`. It works on the Order
  service. It shows an <input> for the customer, a button `Add tea` that adds the line
  { name: 'tea', qty: 1 }, a button `One more` that raises the qty of the last line by one,
  <p data-testid="pieces"> with the pieces, and a button `Save`.
- `Save` stores the order in localStorage under the key `order`, as JSON with exactly the keys customer and
  lines. It also emits `save` with a plain copy of the same data: later changes in the form do not change
  what was emitted, and structuredClone accepts it.
```

```ts check=angular/src/app/a5.spec.ts
import { TestBed } from '@angular/core/testing';
import { Order } from './a5/order';
import { OrderForm } from './a5/order-form';

test('saves a plain copy', async () => {
  localStorage.clear();
  const saved: unknown[] = [];
  const fixture = TestBed.createComponent(OrderForm);
  fixture.componentInstance.save.subscribe((order) => void saved.push(order));
  const host: HTMLElement = fixture.nativeElement;
  const pieces = () => host.querySelector('[data-testid=pieces]')?.textContent?.trim();
  const click = async (name: string) => {
    [...host.querySelectorAll('button')].find((button) => button.textContent?.trim() === name)!.click();
    await fixture.whenStable();
  };

  await fixture.whenStable();
  expect(pieces()).toBe('0');
  const input = host.querySelector('input')!;
  input.value = 'Ada';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await click('Add tea');
  await click('Add tea');
  await click('One more');
  expect(pieces()).toBe('3');
  await click('Save');
  await click('One more');
  expect(pieces()).toBe('4');

  const expected = { customer: 'Ada', lines: [{ name: 'tea', qty: 1 }, { name: 'tea', qty: 2 }] };
  expect(JSON.parse(localStorage.getItem('order')!)).toEqual(expected);
  expect(saved).toHaveLength(1);
  expect(structuredClone(saved[0])).toEqual(expected);

  TestBed.inject(Order).lines.push({ name: 'cake', qty: 5 });
  await fixture.whenStable();
  expect(pieces()).toBe('9');
});
```

## How the checks were tried

On 2026-12-28, with the 0.14.0 tarballs, Node 26 and the setup above for all three frameworks. A correct answer to each of the 15 tasks passes its check and the type check, and one with a typical mistake for each task fails it. That was before any model ran the tasks.

## What the tasks leave out

- **The server rules** (React 15, Vue 12 and 13, Angular 10): a check needs a server build, which is a project of its own.
- **Setting up the plugin** (rule 1): the project comes with it, because a mistake there fails all five tasks at once and says nothing about the other rules.
- **Signal forms** (Angular 3): A2 covers the same rule with a stable API.

## Results

Run and judged on 2026-12-28, with the 0.14.0 tarballs, one run for each model and framework. All six runs opened their rules page.

| Run | 1 | 2 | 3 | 4 | 5 |
| :-- | :-- | :-- | :-- | :-- | :-- |
| React, Sonnet 5.6 | pass | pass | pass | pass | pass |
| React, Haiku 5.5 | pass | pass | pass | pass | pass |
| Vue, Sonnet 5.6 | pass | pass | pass | pass | pass |
| Vue, Haiku 5.5 | pass | pass | pass | pass | pass |
| Angular, Sonnet 5.6 | pass | pass | pass | pass | pass |
| Angular, Haiku 5.5 | pass | pass | **fail** | pass | pass |

29 of 30. The type checks are clean, and the search for the framework's own state API finds only `computed` in both `a2`, which is allowed.

**The failure is the check's, not the rules page's.** Haiku's A3 shows `Saved 1 times` where the check wants `1`. The task says only that the element "shows how many times this component has saved". With the number taken out of the text, the same answer passes. Before the next trial, let the task ask for the number alone. The check was left as it was.

The runs passed after corrections of their own, and those showed more than the failure did. What was changed in the docs:

- **React, a callback prop in an effect.** Both runs first had an effect that ran again for a new `onSearch`, inside `untrack` too. `useEffectEvent` does not help (tried). A ref does: rule 13, a section in `effect.md` and a line in `limits.md`.
- **A rune returned from a function.** Vue Haiku first wrote `return $derived.by(…)`, a compile error, and then `return slug`, which gives the value once. Vue rules 3 and 6 and its paste block, React rule 8 and Angular rule 8 now say it, and so does `vue-derived-and-effect.md`.
- **Angular `untrack`.** Haiku did not find where it comes from and used Angular's `untracked`. Rule 5 and the paste block now name `@re-runes/angular`. They and three other pages now agree that an effect may write what it reads if the value settles.
- **React rule 5** says that a plain class field is not state. **Vue rule 11** says that development warns about a bare `$effect`.
- **Four getting-started pages** say that the rules page ships since 0.14.0, not "from the next release".

No defect in the library was found. Vue Haiku's report that `const x = $derived.by(…)` in a function does not compile is wrong: its code was `return $derived.by(…)`, and the `const` form compiles and works.
