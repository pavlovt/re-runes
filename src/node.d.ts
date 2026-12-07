// The one Node.js function used, declared here to avoid depending on @types/node.
declare module 'node:url' {
  export function fileURLToPath(url: URL): string;
}
