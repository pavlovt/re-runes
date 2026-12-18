import { $derived, $state } from '@re-runes/angular';
import { api, type User } from './api';

export class Session {
  user: User | null;
  signedIn = $derived.by(() => this.user !== null);

  constructor(user: User | null = null) {
    this.user = $state.raw(user);
  }

  async refresh() {
    this.user = await api.me();
  }

  async signIn() {
    this.user = await api.signIn();
  }

  async signOut() {
    await api.signOut();
    this.user = null;
  }
}
