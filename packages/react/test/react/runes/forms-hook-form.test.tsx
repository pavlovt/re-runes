import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { HookFormSignup } from '../sources/forms-hook-form';

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const text = (label: string) => screen.getByLabelText(label).textContent;
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));

describe('React Hook Form with runes', () => {
  test('a rule that fails shows its message and does not save', async () => {
    const save = vi.fn(async () => {});
    render(<HookFormSignup save={save} />);
    type('email', 'nope');
    submit();
    expect((await screen.findAllByRole('alert')).map((alert) => alert.textContent)).toEqual(['Name is required', 'Enter an email address']);
    expect(save).not.toHaveBeenCalled();
    expect(text('status')).toBe('editing');
  });

  test('$derived follows useWatch()', async () => {
    render(<HookFormSignup save={async () => {}} />);
    expect(screen.getByText('Hello, stranger')).toBeTruthy();
    type('name', 'Ada');
    await waitFor(() => expect(screen.getByText('Hello, Ada')).toBeTruthy());
  });

  test('a subscribe() in an $effect counts the edits', async () => {
    render(<HookFormSignup save={async () => {}} />);
    expect(text('edits')).toBe('0');
    type('name', 'A');
    type('name', 'Ad');
    await waitFor(() => expect(text('edits')).toBe('2'));
  });

  test('a valid form saves its values, writes state after the await, and resets', async () => {
    let finish!: () => void;
    const save = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<HookFormSignup save={save} />);
    type('name', 'Ada');
    type('email', 'ada@example.com');
    // A Controller field, with its own conversion.
    type('seats', '4');
    submit();
    await waitFor(() => expect(save).toHaveBeenCalledWith({ name: 'Ada', email: 'ada@example.com', seats: 4 }));
    expect(text('status')).toBe('saving');
    expect((screen.getByRole('button', { name: 'Sign up' }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => finish());
    await waitFor(() => expect(text('status')).toBe('saved'));
    expect((screen.getByLabelText('name') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('seats') as HTMLInputElement).value).toBe('1');
    expect(screen.getByText('Hello, stranger')).toBeTruthy();
  });

  test('a save that fails leaves the values in the form', async () => {
    const save = vi.fn(async () => {
      throw new Error('offline');
    });
    render(<HookFormSignup save={save} />);
    type('name', 'Ada');
    submit();
    await waitFor(() => expect(text('status')).toBe('failed'));
    expect((screen.getByLabelText('name') as HTMLInputElement).value).toBe('Ada');
  });
});
