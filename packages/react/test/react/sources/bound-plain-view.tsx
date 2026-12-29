import { plain } from './bound-plain';

export function Plain() {
  return <p>{plain.current ?? 'loading'}</p>;
}
