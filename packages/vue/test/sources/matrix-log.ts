// What the module of the matrix did while it loaded: each write of its body, and whether it was refused.
export const log: string[] = [];

export function attempt(label: string, write: () => void): void {
  try {
    write();
    log.push(`${label}: allowed`);
  } catch (error) {
    log.push(`${label}: ${/module-level state was changed while rendering/.test((error as Error).message) ? 'refused' : `failed (${(error as Error).message})`}`);
  }
}
