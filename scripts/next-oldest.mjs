// `withReRunes` on the oldest Next.js that installs beside React 19 (15.0.4; earlier ones ask for a
// release candidate of React 19), which the example cannot run: it is
// written for the newest. Packs the built packages into a folder of its own, installs them there with
// that Next, and asks for a page from a production build and from the Turbopack dev server. The app
// has a Turbopack rule of its own too, which 15.0 to 15.2 take in another form (R-BN5d).
//
// Run `npm run build` first. `node scripts/next-oldest.mjs [next version]`
import { execSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const version = process.argv[2] ?? '15.0.4';
const root = join(import.meta.dirname, '..');
const app = mkdtempSync(join(tmpdir(), 're-runes-next-'));
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1' };

const write = (file, text) => {
  mkdirSync(join(app, file, '..'), { recursive: true });
  writeFileSync(join(app, file), text);
};

const tarball = (name) => {
  const folder = join(root, 'packages', name);
  const out = execSync(`npm pack --json --pack-destination "${app}"`, { cwd: folder, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return `file:./${JSON.parse(out.slice(out.indexOf('[')))[0].filename}`;
};

const [core, transform, react] = ['core', 'transform', 'react'].map(tarball);
write(
  'package.json',
  JSON.stringify({
    private: true,
    dependencies: { '@re-runes/react': react, next: version, react: '^19', 'react-dom': '^19' },
    devDependencies: { typescript: '~5.9', '@types/react': '^19', '@types/node': '^22' },
    overrides: { '@re-runes/core': core, '@re-runes/transform': transform },
  }),
);
write('app/layout.tsx', 'export default function Layout({ children }: { children: React.ReactNode }) {\n  return <html><body>{children}</body></html>;\n}\n');
write('app/counter.rune.ts', "import { $state } from '@re-runes/react';\nexport const counter = $state({ n: 41 });\n");
write('app/marked.ts', "export const marked: string = 'NOT_LOADED';\n");
write(
  'app/page.tsx',
  `'use client';
import { $derived } from '@re-runes/react';
import { counter } from './counter.rune';
import { marked } from './marked';
export default function Page() {
  const next = $derived(counter.n + 1);
  return <p id="out">{\`value \${next} \${marked}\`}</p>;
}
`,
);
write('next.config.mjs', `import { withReRunes } from '@re-runes/react/next';
export default withReRunes({ experimental: { turbo: { rules: { '*.ts': { loaders: ['mark-loader'] } } } } });
`);

const run = (command) => execSync(command, { cwd: app, env, stdio: 'inherit' });
run('npm install --no-audit --no-fund');
// Turbopack finds a loader by the name of a package.
write('node_modules/mark-loader/package.json', '{ "name": "mark-loader", "version": "1.0.0", "main": "index.js" }');
write('node_modules/mark-loader/index.js', "module.exports = (source) => source.replace('NOT_LOADED', 'loaded');\n");

const next = join(app, 'node_modules/next/dist/bin/next');

/** Starts `next`, waits until the page answers, and returns its text. */
async function page(args, port) {
  const server = spawn(process.execPath, [next, ...args, '-p', String(port)], { cwd: app, env, stdio: 'inherit' });
  try {
    for (const end = Date.now() + 180_000; Date.now() < end; ) {
      if (server.exitCode !== null) throw new Error(`next ${args.join(' ')} stopped with ${server.exitCode}`);
      const answer = await fetch(`http://localhost:${port}/`, { headers: { accept: 'text/html' } }).catch(() => null);
      if (answer) {
        const text = await answer.text();
        if (!answer.ok) throw new Error(`next ${args.join(' ')} answered ${answer.status}`);
        return /<p id="out">([^<]*)<\/p>/.exec(text)?.[1];
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error(`next ${args.join(' ')} did not answer`);
  } finally {
    server.kill();
  }
}

/** The loader of the app runs only where its rule is read, which is Turbopack. */
function expect(what, got, wanted) {
  if (got !== wanted) throw new Error(`${what}: the page says "${got}", not "${wanted}"`);
  console.log(`ok: ${what}`);
}

run(`node "${next}" build`);
expect(`Next ${version}, a production build`, await page(['start'], 4715), 'value 42 NOT_LOADED');
expect(`Next ${version}, the Turbopack dev server`, await page(['dev', '--turbopack'], 4716), 'value 42 loaded');

try {
  rmSync(app, { recursive: true, force: true, maxRetries: 5 });
} catch {
  // Windows keeps a file open a little after the server has stopped.
}
