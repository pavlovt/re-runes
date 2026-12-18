import { useFactory } from '@re-runes/react';
import { LoginForm, login } from './forms-model.rune';

export function LoginFields({ form }: { form: LoginForm }) {
  return (
    <div>
      <input aria-label="email" value={form.email} onChange={(event) => form.change('email', event.target.value)} onBlur={() => form.touch()} />
      <input aria-label="password" type="password" value={form.password} onChange={(event) => form.change('password', event.target.value)} onBlur={() => form.touch()} />
      {form.touched && form.emailError && <p role="alert">{form.emailError}</p>}
      <button disabled={!form.valid}>Log in</button>
    </div>
  );
}

// The same form, kept for the whole app.
export function SharedLogin() {
  return (
    <div>
      <LoginFields form={login} />
      <button onClick={() => login.clear()}>Clear</button>
    </div>
  );
}

export function Status() {
  return <output>{login.valid ? 'ready' : 'incomplete'}</output>;
}

// And one for each place that needs its own.
export function OwnLogin() {
  const form = useFactory(() => new LoginForm());
  return <LoginFields form={form} />;
}
