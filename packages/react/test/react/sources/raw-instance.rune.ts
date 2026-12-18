import { $derived, $state } from '@re-runes/react';

export class Session {
  user: { name: string } | null;
  signedIn = $derived.by(() => this.user !== null);
  constructor() {
    this.user = $state.raw(null);
  }
  signIn() { this.user = { name: 'Ann' }; }
  signOut() { this.user = null; }
}
export class Shop {
  session: Session;
  deepSession = $state(new Session());
  constructor() {
    this.session = $state.raw(new Session());
  }
}
export const shop = new Shop();
