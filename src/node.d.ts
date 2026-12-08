// The few Node.js functions used, declared here to avoid depending on @types/node.
declare module 'node:url' {
  export function fileURLToPath(url: URL): string;
}

declare module 'node:fs/promises' {
  export function readFile(file: string | URL, encoding: 'utf8'): Promise<string>;
}
