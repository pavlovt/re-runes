import { shop } from './raw-instance.rune';

export function RawHeader() {
  const { session } = shop;
  return session.user ? (
    <p data-testid="raw">
      {session.user.name}
      <button data-testid="raw-out" onClick={() => session.signOut()} />
    </p>
  ) : (
    <button data-testid="raw-in" onClick={() => session.signIn()} />
  );
}

export function DeepHeader() {
  const session = shop.deepSession;
  return session.user ? (
    <p data-testid="deep">
      {session.user.name}
      <button data-testid="deep-out" onClick={() => session.signOut()} />
    </p>
  ) : (
    <button data-testid="deep-in" onClick={() => session.signIn()} />
  );
}

export function Plain({ session }: { session: { user: { name: string } | null; signOut(): void } }) {
  return session.user ? <p data-testid="prop">{session.user.name}<button onClick={() => session.signOut()} /></p> : <p data-testid="prop">none</p>;
}
export function PropHeader() {
  const { session } = shop;
  return <Plain session={session} />;
}

export function FlatHeader() {
  const { session } = shop;
  return (
    <p data-testid="flat">
      {session.user ? session.user.name : 'none'}
      <button data-testid="flat-in" onClick={() => session.signIn()} />
    </p>
  );
}
