// A rune file with components: state shared by them, and assigned to.
import { $state } from '@re-runes/react';

let page = $state(1);

export function Pager() {
  return <button onClick={() => page++}>next</button>;
}

export function PageNumber() {
  return <p data-testid="page">{page}</p>;
}
