// Starts `store-api` of Hino, from a clone of Hino beside this repository, with a database of its own in a folder.
//
//   PORT       where the API listens (4610)
//   APP_URL    where a browser reaches the shop: changes are accepted from pages of this origin only
//   DATA_DIR   the folder of the database (`.data`); an empty one is filled with made-up rows
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const api = new URL('../../../../../hino/integrations/store-api/', import.meta.url);
const main = new URL('dist/main.js', api);

if (!existsSync(main)) {
  console.error(
    `store-api is not built: there is no ${fileURLToPath(main)}\n` +
      'Clone https://github.com/pavlovt/hino as `hino`, beside the folder that holds re-runes, then in hino/integrations:\n' +
      '  pnpm install\n  pnpm --filter store-api build',
  );
  process.exit(1);
}

process.env.PORT ??= '4610';
process.env.APP_URL ??= 'http://localhost:3610';
process.env.DATA_DIR ??= fileURLToPath(new URL('../.data', import.meta.url));
process.env.MIGRATIONS_DIR ??= fileURLToPath(new URL('migrations', api));
process.env.DEVELOPMENT ??= 'true';
// A new one for each start, so a sign-in does not outlive the API. Set it to keep the sessions.
process.env.BETTER_AUTH_SECRET ??= randomBytes(32).toString('base64');

await import(main.href);
