// Makes every copy of some packages in the workspace one version, for a CI job that tries the oldest
// one a peer range takes. `npm install --no-save` is not enough: a version outside the range of a
// package's own dev dependency leaves a second copy under that package.
//
// `node scripts/pin.cjs name@version ...`, then `npm install`. It changes package.json files and the
// lock file, so it is for a checkout that is thrown away.
const fs = require('fs');
const pins = Object.fromEntries(process.argv.slice(2).map((arg) => [arg.slice(0, arg.lastIndexOf('@')), arg.slice(arg.lastIndexOf('@') + 1)]));
const edit = (file, change) => {
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  change(json);
  fs.writeFileSync(file, JSON.stringify(json, null, 2) + '\n');
};
edit('package.json', (root) => {
  root.overrides = { ...root.overrides, ...pins };
  for (const name in pins) if (root.devDependencies?.[name]) root.devDependencies[name] = pins[name];
});
for (const dir of fs.readdirSync('packages')) {
  edit(`packages/${dir}/package.json`, (json) => {
    // npm 10 does not apply an override to a peer dependency of a workspace, so that becomes a dev
    // dependency of it here as well.
    for (const name in pins) {
      if (json.devDependencies?.[name] || json.peerDependencies?.[name]) (json.devDependencies ??= {})[name] = pins[name];
    }
  });
}
edit('package-lock.json', (lock) => {
  for (const key of Object.keys(lock.packages)) {
    const name = key.split('node_modules/').pop();
    if (key.includes('node_modules/') && name in pins) {
      delete lock.packages[key];
      fs.rmSync(key, { recursive: true, force: true });
    }
  }
});
