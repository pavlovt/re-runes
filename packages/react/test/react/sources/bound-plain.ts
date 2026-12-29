// A bound resource made in a file that is not a rune file: no name says that this is shared state.
import { resource } from './bound-plain-http';

export const plain = resource<string>(() => '/plain');
