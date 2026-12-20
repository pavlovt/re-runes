// An assigned $derived in a server render. Vue's `computed` does not cache while a component is set up
// on the server, so the written value has to survive that.
import { createSSRApp, defineComponent, h, ref } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { describe, expect, it } from 'vitest';
import { writableDerived } from '../src/internal.ts';
import { Draft } from './sources/draft.rune';

describe('an assigned $derived in a server render', () => {
  it('shows the assigned value of a class field', async () => {
    const html = await renderToString(
      createSSRApp(
        defineComponent({
          setup() {
            const draft = new Draft();
            draft.confirm(50);
            return () => h('p', String(draft.shown));
          },
        }),
      ),
    );
    expect(html).toBe('<p>50</p>');
  });

  it('shows the assigned value of a plain derived, however often it is read', async () => {
    const html = await renderToString(
      createSSRApp(
        defineComponent({
          setup() {
            const source = ref(1);
            const derived = writableDerived(() => source.value * 2);
            derived.value = 50;
            return () => h('p', `${derived.value},${derived.value}`);
          },
        }),
      ),
    );
    expect(html).toBe('<p>50,50</p>');
    expect(html).not.toContain('2');
  });
});
