import { $derived, $state } from '@re-runes/react';

export class LoginForm {
  email = $state('');
  password = $state('');
  touched = $state(false);

  emailError = $derived(/^\S+@\S+\.\S+$/.test(this.email) ? '' : 'Enter an email address');
  passwordError = $derived(this.password.length >= 8 ? '' : 'At least 8 characters');
  valid = $derived(!this.emailError && !this.passwordError);

  /** A method, so that a component that got the form as a prop does not assign to it. */
  change(field: 'email' | 'password', value: string) {
    this[field] = value;
  }

  touch() {
    this.touched = true;
  }

  clear() {
    this.email = '';
    this.password = '';
    this.touched = false;
  }
}

// One for the whole app: any component can show or change it.
export const login = new LoginForm();
