// The tests that read `dist` need a build of this version. A `dist` from before a version bump
// loads fine and fails in confusing ways (`0.11.4 (esm)` where `0.12.0 (esm)` was expected).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Throws with what to do if `dist` is missing, or was built from another version than package.json has. */
export function assertBuilt(): void {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const { version } = JSON.parse(readFileSync(`${root}package.json`, 'utf8')) as { version: string };
  const dist = `${root}dist`;
  const files = existsSync(dist) ? readdirSync(dist).filter((file) => /\.c?js$/.test(file)) : [];
  // The build puts its version into the output (the warning about two copies says it).
  if (!files.some((file) => readFileSync(`${dist}/${file}`, 'utf8').includes(JSON.stringify(version)))) {
    throw new Error(
      `packages/react/dist is missing or was built from another version than package.json (${version}): run npm run build`,
    );
  }
}
