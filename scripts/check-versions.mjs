// Fails unless the five packages have one version, so that a release never publishes a mix.
//
//   node scripts/check-versions.mjs
import { readFileSync } from 'node:fs';

const names = ['core', 'transform', 'react', 'vue', 'angular'];
const versions = new Map(
  names.map((name) => [
    name,
    JSON.parse(readFileSync(new URL(`../packages/${name}/package.json`, import.meta.url), 'utf8')).version,
  ]),
);

if (new Set(versions.values()).size !== 1) {
  const lines = [...versions].map(([name, version]) => `  @re-runes/${name}: ${version}`);
  console.error(`The packages must have one version:\n${lines.join('\n')}`);
  process.exit(1);
}
console.log(`all five packages are at ${[...versions.values()][0]}`);
