// Freezes the compiled output of the fixtures in packages/*/test/frozen/src, as the compiler of this
// version writes it, into packages/*/test/frozen/<version>/, and runs the frozen tests over every
// folder. Run it at a release, after `changeset version` (RELEASING.md): a folder that exists is
// never written again, since it stands for what that version's compiler gave to people.
//   npm run freeze            the version of the packages
//   npm run freeze -- 1.2.0   that version
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const version = process.argv[2] ?? JSON.parse(readFileSync(new URL('../packages/core/package.json', import.meta.url), 'utf8')).version;
if (!/^\d+\.\d+\.\d+/.test(version)) {
  console.error(`freeze: "${version}" is not a version`);
  process.exit(1);
}
const tests = {
  react: 'test/react/runes/frozen.test.tsx',
  vue: 'test/frozen.test.ts',
  angular: 'test/frozen.test.ts',
};

function run(name, file, freeze) {
  const result = spawnSync('npx', ['vitest', 'run', file], {
    cwd: new URL(`../packages/${name}/`, import.meta.url),
    env: { ...process.env, FREEZE: freeze ? version : '' },
    stdio: freeze ? 'ignore' : 'inherit',
    shell: true,
  });
  return result.status ?? 1;
}

let failed = 0;
for (const [name, file] of Object.entries(tests)) {
  // Twice: the first run writes the folder, the second finds it and runs every folder.
  run(name, file, true);
  failed += run(name, file, false);
}
if (failed) process.exit(1);
console.log(`freeze: the fixtures of ${version} are in packages/{react,vue,angular}/test/frozen/${version}`);
