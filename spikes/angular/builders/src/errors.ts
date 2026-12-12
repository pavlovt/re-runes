import { codeFrameColumns } from '@babel/code-frame';

/** A mistake in the user's code, with the place where it is. */
export class RuneError extends Error {
  override name = 'RuneError';
  readonly loc: { line: number; column: number };
  readonly frame: string;

  /** `offset` is a place in `code`, which is the whole file. */
  constructor(message: string, offset: number, code: string, filename: string) {
    const before = code.slice(0, offset).split('\n');
    const loc = { line: before.length, column: before[before.length - 1]!.length };
    const frame = codeFrameColumns(code, { start: { line: loc.line, column: loc.column + 1 } });
    super(`re-runes: ${message}\n${filename}:${loc.line}:${loc.column + 1}\n${frame}`);
    this.loc = loc;
    this.frame = frame;
  }
}
