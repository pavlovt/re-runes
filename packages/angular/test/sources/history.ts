import { $effect, $state, batch, untrack } from '@re-runes/angular';

export const draft = $state({ title: '', body: '' });

/** What the buttons read. */
export const history = $state({ canUndo: false, canRedo: false });

type Draft = typeof draft;
const undoStack: Draft[] = [];
const redoStack: Draft[] = [];
let current: Draft = $state.snapshot(draft);

function refresh() {
  history.canUndo = undoStack.length > 0;
  history.canRedo = redoStack.length > 0;
}

// Runs after each change of the draft and records what it was before.
$effect.root(() => {
  $effect(() => {
    const next: Draft = $state.snapshot(draft);
    untrack(() => {
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      undoStack.push(current);
      redoStack.length = 0;
      current = next;
      refresh();
    });
  });
});

function restore(version: Draft) {
  // Set first, so that the effect finds nothing new to record.
  current = version;
  batch(() => Object.assign(draft, version));
  refresh();
}

export function undo() {
  const previous = undoStack.pop();
  if (!previous) return;
  redoStack.push(current);
  restore(previous);
}

export function redo() {
  const next = redoStack.pop();
  if (!next) return;
  undoStack.push(current);
  restore(next);
}
