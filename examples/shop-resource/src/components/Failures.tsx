import { dismiss, failures } from '../shop/failures.rune';

export function Failures() {
  if (!failures.message) return null;
  return (
    <p role="alert">
      {failures.message} <button onClick={dismiss}>Dismiss</button>
    </p>
  );
}
