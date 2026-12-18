import { $derived, $effect, $state } from '@re-runes/react';
import { Controller, useForm, useWatch } from 'react-hook-form';

interface Values {
  name: string;
  email: string;
  seats: number;
}

export function HookFormSignup({ save }: { save: (values: Values) => Promise<void> }) {
  const { register, control, handleSubmit, reset, subscribe, formState } = useForm<Values>({
    defaultValues: { name: '', email: '', seats: 1 },
  });
  // The state around the form is runes.
  let status = $state<'editing' | 'saving' | 'saved' | 'failed'>('editing');
  let edits = $state(0);

  // useWatch re-renders on each change of the field, and $derived follows it.
  // (watch() would do the same, but React Compiler refuses to compile a component that calls it.)
  const name = useWatch({ control, name: 'name' });
  const greeting = $derived(name ? `Hello, ${name}` : 'Hello, stranger');

  // subscribe() reports a change without a render. It returns its cleanup, which an effect passes on.
  $effect(() => subscribe({ formState: { values: true }, callback: () => (edits += 1) }));

  const submit = handleSubmit(async (values) => {
    status = 'saving';
    try {
      await save(values);
      status = 'saved';
      reset();
    } catch {
      status = 'failed';
    }
  });

  return (
    <form onSubmit={submit}>
      <input aria-label="name" {...register('name', { required: 'Name is required' })} />
      {formState.errors.name && <p role="alert">{formState.errors.name.message}</p>}

      <input aria-label="email" {...register('email', { pattern: { value: /^\S+@\S+\.\S+$/, message: 'Enter an email address' } })} />
      {formState.errors.email && <p role="alert">{formState.errors.email.message}</p>}

      <Controller
        control={control}
        name="seats"
        render={({ field }) => (
          <input aria-label="seats" type="number" min={1} value={field.value} onChange={(event) => field.onChange(event.target.valueAsNumber || 1)} onBlur={field.onBlur} />
        )}
      />

      <button type="submit" disabled={formState.isSubmitting}>
        Sign up
      </button>
      <output>{greeting}</output>
      <output aria-label="status">{status}</output>
      <output aria-label="edits">{edits}</output>
    </form>
  );
}
