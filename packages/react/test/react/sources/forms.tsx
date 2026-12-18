import { $derived, $effect, $state } from '@re-runes/react';
import type { FormEvent } from 'react';

export function Greeting() {
  let name = $state('');
  return (
    <label>
      Name
      <input value={name} onChange={(event) => (name = event.target.value)} />
      <output>Hello, {name || 'stranger'}</output>
    </label>
  );
}

const initial = () => ({ name: '', email: '', plan: 'free', seats: 1, agree: false, notes: '' });

export function Signup({ onSubmit }: { onSubmit: (values: ReturnType<typeof initial>) => void }) {
  let form = $state(initial());
  const touched = $state<Record<string, boolean>>({});

  const errors = $derived({
    name: form.name.trim() ? '' : 'Name is required',
    email: /^\S+@\S+\.\S+$/.test(form.email) ? '' : 'Enter an email address',
    agree: form.agree ? '' : 'Accept the terms',
  });
  const valid = $derived(Object.values(errors).every((message) => !message));

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    onSubmit($state.snapshot(form));
    form = initial();
    for (const key of Object.keys(touched)) delete touched[key];
  }

  return (
    <form onSubmit={submit} onReset={() => (form = initial())}>
      <input aria-label="name" value={form.name} onChange={(event) => (form.name = event.target.value)} onBlur={() => (touched.name = true)} />
      {touched.name && errors.name && <p role="alert">{errors.name}</p>}

      <input aria-label="email" type="email" value={form.email} onChange={(event) => (form.email = event.target.value)} onBlur={() => (touched.email = true)} />
      {touched.email && errors.email && <p role="alert">{errors.email}</p>}

      <select aria-label="plan" value={form.plan} onChange={(event) => (form.plan = event.target.value)}>
        <option value="free">Free</option>
        <option value="team">Team</option>
      </select>

      <input aria-label="seats" type="number" min={1} value={form.seats} onChange={(event) => (form.seats = event.target.valueAsNumber || 1)} />

      <textarea aria-label="notes" value={form.notes} onChange={(event) => (form.notes = event.target.value)} />

      <label>
        <input type="checkbox" checked={form.agree} onChange={(event) => (form.agree = event.target.checked)} /> I agree
      </label>

      <button type="submit" disabled={!valid}>
        Sign up
      </button>
      <button type="reset">Clear</button>
    </form>
  );
}

export function Choice() {
  let color = $state('red');
  return (
    <fieldset>
      {['red', 'green'].map((option) => (
        <label key={option}>
          <input type="radio" name="color" value={option} checked={color === option} onChange={() => (color = option)} /> {option}
        </label>
      ))}
      <output>{color}</output>
    </fieldset>
  );
}

export function TextField({ label, value, onChange, error }: { label: string; value: string; onChange: (value: string) => void; error?: string }) {
  return (
    <div>
      <label>
        {label}
        <input value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={Boolean(error)} />
      </label>
      {error && <span role="alert">{error}</span>}
    </div>
  );
}

export function Profile() {
  const profile = $state({ first: '', last: '' });
  const full = $derived(`${profile.first} ${profile.last}`.trim());
  return (
    <div>
      <TextField label="First" value={profile.first} onChange={(value) => (profile.first = value)} />
      <TextField label="Last" value={profile.last} onChange={(value) => (profile.last = value)} error={profile.last ? undefined : 'Required'} />
      <output>{full}</output>
    </div>
  );
}

export function Username({ taken }: { taken: (name: string) => Promise<boolean> }) {
  let name = $state('');
  let status = $state<'idle' | 'checking' | 'taken' | 'free'>('idle');

  // Waits until typing stops, then asks. Typing again cancels the wait and drops the late answer.
  $effect(() => {
    const value = name;
    if (!value) {
      status = 'idle';
      return;
    }
    status = 'checking';
    let current = true;
    const timer = setTimeout(async () => {
      const isTaken = await taken(value);
      if (current) status = isTaken ? 'taken' : 'free';
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  });

  return (
    <div>
      <input aria-label="username" value={name} onChange={(event) => (name = event.target.value)} />
      <output>{status}</output>
    </div>
  );
}

export function Saving({ save }: { save: (name: string) => Promise<void> }) {
  let name = $state('');
  let status = $state<'idle' | 'saving' | 'saved' | 'failed'>('idle');

  async function submit(event: FormEvent) {
    event.preventDefault();
    status = 'saving';
    try {
      await save(name);
      status = 'saved';
    } catch {
      status = 'failed';
    }
  }

  return (
    <form onSubmit={submit}>
      <input aria-label="name" value={name} disabled={status === 'saving'} onChange={(event) => (name = event.target.value)} />
      <button disabled={status === 'saving'}>{status === 'saving' ? 'Saving…' : 'Save'}</button>
      <output>{status}</output>
    </form>
  );
}
