import { codeFrameColumns } from '@babel/code-frame';
import type { Node } from '@babel/types';

/** A mistake in the user's code, with the place where it is. */
export class RuneError extends Error {
  override name = 'RuneError';
  readonly loc: { line: number; column: number };
  readonly frame: string;

  constructor(message: string, node: Node, code: string, filename: string) {
    const start = node.loc?.start ?? { line: 1, column: 0 };
    const loc = { line: start.line, column: start.column };
    const frame = codeFrameColumns(code, { start: { line: loc.line, column: loc.column + 1 } });
    super(`re-runes: ${message}\n${filename}:${loc.line}:${loc.column + 1}\n${frame}`);
    this.loc = loc;
    this.frame = frame;
  }
}
