---
'@re-runes/transform': patch
---

A rune assigned to a private field in the constructor (`this.#count = $state(0)`) is compiled in Vue and Angular. Before, the call was left as it was and ran as "$state is not defined" with no error from the compiler. The declaration `#count: number;` keeps its name and loses its type, as a public field's does.
