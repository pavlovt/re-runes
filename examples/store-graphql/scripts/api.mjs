// Starts `store-api` of Hino, from a clone of Hino, with a database of its own in a folder.
//
//   HINO_DIR   the clone; without it, the folder `hino` beside the re-runes repository, or else one level higher
//   PORT       where the API listens (4610)
//   APP_URL    where a browser reaches the shop: changes are accepted from pages of this origin only
//   DATA_DIR   the folder of the database (`.data`); an empty one is filled with made-up rows
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const inExample = (path) => resolve(import.meta.dirname, '..', path);

const { HINO_DIR } = process.env;
const clones = HINO_DIR ? [resolve(HINO_DIR)] : [inExample('../../../hino'), inExample('../../../../hino')];
const clone = clones.find((path) => existsSync(path));
if (!clone) {
  console.error(
    `There is no clone of Hino. Looked for:\n${clones.map((path) => `  ${path}\n`).join('')}` +
      'Clone https://github.com/pavlovt/hino as `hino` beside the re-runes repository, or set HINO_DIR to where it is.',
  );
  process.exit(1);
}

const api = resolve(clone, 'integrations/store-api');
const main = resolve(api, 'dist/main.js');
if (!existsSync(main)) {
  console.error(
    `store-api is not built: there is no ${main}\n` +
      `In ${resolve(clone, 'integrations')}:\n  pnpm install\n  pnpm --filter store-api build`,
  );
  process.exit(1);
}

process.env.PORT ??= '4610';
process.env.APP_URL ??= 'http://localhost:3610';
process.env.DATA_DIR ??= inExample('.data');
process.env.MIGRATIONS_DIR ??= resolve(api, 'migrations');
process.env.DEVELOPMENT ??= 'true';
// A new one for each start, so a sign-in does not outlive the API. Set it to keep the sessions.
process.env.BETTER_AUTH_SECRET ??= randomBytes(32).toString('base64');

await import(pathToFileURL(main).href);
