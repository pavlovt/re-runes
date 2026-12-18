import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Choice, Greeting, Profile, Saving, Signup, Username } from '../sources/forms';
import { OwnLogin, SharedLogin, Status } from '../sources/forms-model';
import { login } from '../sources/forms-model.rune';

afterEach(() => {
  login.clear();
  vi.useRealTimers();
});

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const status = () => screen.getByRole('status').textContent;

describe('forms', () => {
  test('a controlled input follows what is typed', () => {
    render(<Greeting />);
    expect(status()).toBe('Hello, stranger');
    type('Name', 'Ada');
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Ada');
    expect(status()).toBe('Hello, Ada');
  });

  test('a form object with checks that are derived, touched fields, submit and reset', () => {
    const onSubmit = vi.fn();
    render(<Signup onSubmit={onSubmit} />);
    const button = screen.getByRole('button', { name: 'Sign up' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    // Not shown before the field was visited.
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.blur(screen.getByLabelText('name'));
    expect(screen.getByRole('alert').textContent).toBe('Name is required');

    type('name', 'Ada');
    expect(screen.queryByRole('alert')).toBeNull();
    type('email', 'ada@example.com');
    fireEvent.change(screen.getByLabelText('plan'), { target: { value: 'team' } });
    fireEvent.change(screen.getByLabelText('seats'), { target: { value: '4' } });
    type('notes', 'hi');
    expect(button.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('I agree'));
    expect(button.disabled).toBe(false);

    fireEvent.click(button);
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Ada', email: 'ada@example.com', plan: 'team', seats: 4, agree: true, notes: 'hi' });
    // Cleared after the submit.
    expect((screen.getByLabelText('name') as HTMLInputElement).value).toBe('');
    expect(button.disabled).toBe(true);
  });

  test('reset puts the first values back', () => {
    render(<Signup onSubmit={() => {}} />);
    type('name', 'Ada');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect((screen.getByLabelText('name') as HTMLInputElement).value).toBe('');
  });

  test('radio buttons', () => {
    render(<Choice />);
    expect(status()).toBe('red');
    fireEvent.click(screen.getByLabelText('green'));
    expect(status()).toBe('green');
    expect((screen.getByLabelText('red') as HTMLInputElement).checked).toBe(false);
  });

  test('a field component takes value and onChange', () => {
    render(<Profile />);
    expect(screen.getByRole('alert').textContent).toBe('Required');
    type('First', 'Ada');
    type('Last', 'Lovelace');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(status()).toBe('Ada Lovelace');
  });

  test('typing in the middle keeps the caret', () => {
    render(<Greeting />);
    const input = screen.getByLabelText<HTMLInputElement>('Name');
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    type('Name', 'abc');
    act(() => {
      setValue.call(input, 'abXc');
      input.setSelectionRange(3, 3);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(input.value).toBe('abXc');
    expect(input.selectionStart).toBe(3);
  });

  test('an effect waits for typing to stop, and drops a late answer', async () => {
    vi.useFakeTimers();
    const asked: string[] = [];
    const taken = vi.fn(async (name: string) => (asked.push(name), name === 'ada'));
    render(<Username taken={taken} />);
    type('username', 'a');
    type('username', 'ad');
    type('username', 'ada');
    expect(status()).toBe('checking');
    await act(() => vi.advanceTimersByTimeAsync(299));
    expect(taken).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(2));
    expect(asked).toEqual(['ada']);
    expect(status()).toBe('taken');
    type('username', '');
    expect(status()).toBe('idle');
  });

  test('a submit that waits writes after the await', async () => {
    let finish!: () => void;
    const save = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<Saving save={save} />);
    type('name', 'Ada');
    fireEvent.click(screen.getByRole('button'));
    expect(save).toHaveBeenCalledWith('Ada');
    expect(status()).toBe('saving');
    expect((screen.getByLabelText('name') as HTMLInputElement).disabled).toBe(true);
    await act(async () => finish());
    expect(status()).toBe('saved');
  });

  test('a form class with derived checks, shared and one for each component', () => {
    render(
      <div>
        <SharedLogin />
        <Status />
        <OwnLogin />
      </div>,
    );
    const [sharedEmail, ownEmail] = screen.getAllByLabelText('email') as HTMLInputElement[];
    const buttons = screen.getAllByRole('button') as HTMLButtonElement[];
    expect(status()).toBe('incomplete');
    fireEvent.change(sharedEmail!, { target: { value: 'a@b.co' } });
    fireEvent.change(screen.getAllByLabelText('password')[0]!, { target: { value: 'longenough' } });
    expect(status()).toBe('ready');
    expect(buttons[0]!.disabled).toBe(false);
    // The other form did not change.
    expect(ownEmail!.value).toBe('');
    expect(buttons[2]!.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(status()).toBe('incomplete');
  });
});
