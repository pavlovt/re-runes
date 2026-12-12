import { draft, history, redo, undo } from './recipes-history.rune';

export function Editor() {
  return (
    <div>
      <input aria-label="title" value={draft.title} onChange={(event) => (draft.title = event.target.value)} />
      <textarea aria-label="body" value={draft.body} onChange={(event) => (draft.body = event.target.value)} />
      <button disabled={!history.canUndo} onClick={undo}>
        Undo
      </button>
      <button disabled={!history.canRedo} onClick={redo}>
        Redo
      </button>
    </div>
  );
}
