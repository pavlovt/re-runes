import { shown } from '../../../../core/test/runes/store.rune';

export function Shown() {
  return <p data-testid="shown">{shown()}</p>;
}
