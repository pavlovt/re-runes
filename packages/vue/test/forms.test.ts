// The forms in docs/vue-forms.md.
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import FormGreeting from './sources/FormGreeting.vue';
import FormLogins from './sources/FormLogins.vue';
import FormProfile from './sources/FormProfile.vue';
import FormSaving from './sources/FormSaving.vue';
import FormSignup from './sources/FormSignup.vue';
import FormUsername from './sources/FormUsername.vue';
import { login } from './sources/forms.rune';

afterEach(() => {
  login.clear();
  vi.useRealTimers();
});

describe('forms', () => {
  it('v-model on a variable', async () => {
    const w = mount(FormGreeting);
    expect(w.get('output').text()).toBe('Hello, stranger');
    await w.get('input').setValue('Ada');
    expect(w.get('output').text()).toBe('Hello, Ada');
  });

  it('a form object with checks that are derived, touched fields, submit and reset', async () => {
    const w = mount(FormSignup);
    const button = () => w.get('button[type=submit]').element as HTMLButtonElement;
    expect(button().disabled).toBe(true);
    expect(w.find('[role=alert]').exists()).toBe(false);
    await w.get('[aria-label=name]').trigger('blur');
    expect(w.get('[role=alert]').text()).toBe('Name is required');

    await w.get('[aria-label=name]').setValue('  Ada ');
    expect(w.find('[role=alert]').exists()).toBe(false);
    await w.get('[aria-label=email]').setValue('ada@example.com');
    await w.get('[aria-label=plan]').setValue('team');
    await w.get('[aria-label=seats]').setValue('4');
    await w.get('[aria-label=notes]').setValue('hi');
    await w.get('input[value=green]').setValue(true);
    expect(button().disabled).toBe(true);
    await w.get('input[type=checkbox]').setValue(true);
    expect(button().disabled).toBe(false);

    await w.get('form').trigger('submit');
    expect(w.emitted('submit')).toEqual([[{ name: 'Ada', email: 'ada@example.com', plan: 'team', seats: 4, agree: true, notes: 'hi', color: 'green' }]]);
    // Cleared after the submit.
    expect((w.get('[aria-label=name]').element as HTMLInputElement).value).toBe('');
    expect(button().disabled).toBe(true);
  });

  it('reset puts the first values back', async () => {
    const w = mount(FormSignup);
    await w.get('[aria-label=name]').setValue('Ada');
    await w.get('form').trigger('reset');
    expect((w.get('[aria-label=name]').element as HTMLInputElement).value).toBe('');
  });

  it('a field component with defineModel', async () => {
    const w = mount(FormProfile);
    expect(w.get('[role=alert]').text()).toBe('Required');
    await w.findAll('input')[0]!.setValue('Ada');
    await w.findAll('input')[1]!.setValue('Lovelace');
    expect(w.find('[role=alert]').exists()).toBe(false);
    expect(w.get('output').text()).toBe('Ada Lovelace');
    // The length is derived from the model inside the field.
    expect(w.findAll('small').map((small) => small.text())).toEqual(['3', '8']);
  });

  it('an effect waits for typing to stop, and drops a late answer', async () => {
    vi.useFakeTimers();
    const asked: string[] = [];
    const taken = vi.fn(async (name: string) => (asked.push(name), name === 'ada'));
    const w = mount(FormUsername, { props: { taken } });
    const type = async (value: string) => {
      await w.get('input').setValue(value);
      await nextTick();
    };
    await type('a');
    await type('ad');
    await type('ada');
    expect(w.get('output').text()).toBe('checking');
    await vi.advanceTimersByTimeAsync(299);
    expect(taken).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    expect(asked).toEqual(['ada']);
    await nextTick();
    expect(w.get('output').text()).toBe('taken');
    await type('');
    expect(w.get('output').text()).toBe('idle');
  });

  it('a submit that waits writes after the await', async () => {
    let finish!: () => void;
    const save = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const w = mount(FormSaving, { props: { save } });
    await w.get('input').setValue('Ada');
    await w.get('form').trigger('submit');
    expect(save).toHaveBeenCalledWith('Ada');
    expect(w.get('output').text()).toBe('saving');
    expect((w.get('input').element as HTMLInputElement).disabled).toBe(true);
    finish();
    await vi.waitFor(() => expect(w.get('output').text()).toBe('saved'));
  });

  it('a form class with derived checks, shared and one for the component', async () => {
    const w = mount(FormLogins);
    const shared = w.get('#shared');
    const own = w.get('#own');
    const button = (root: typeof shared) => root.get('button').element as HTMLButtonElement;
    expect(w.get('output').text()).toBe('incomplete');
    await shared.get('[aria-label=email]').setValue('a@b.co');
    await shared.get('[aria-label=password]').setValue('longenough');
    expect(w.get('output').text()).toBe('ready');
    expect(button(shared).disabled).toBe(false);
    // The form of the component did not change.
    expect((own.get('[aria-label=email]').element as HTMLInputElement).value).toBe('');
    expect(button(own).disabled).toBe(true);
    await shared.get('button[type=button]').trigger('click');
    expect(w.get('output').text()).toBe('incomplete');
    expect((shared.get('[aria-label=email]').element as HTMLInputElement).value).toBe('');
  });
});
