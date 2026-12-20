// Generates the re-runes section of the website from docs/ and README.md:
//
//   npm run website -- <folder of pavlovt.github.io>
//
// It writes projects/re-runes/ there: a landing page, and a page per file in
// docs/. The header, with the site's navigation, is taken from the site's home
// page. It fails if a link in what it wrote leads nowhere. It publishes nothing.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from 'marked';
import { createHighlighter } from 'shiki';

const GITHUB = 'https://github.com/pavlovt/re-runes';
const NPM = 'https://www.npmjs.com/package/@re-runes/';
const COVER = 're-runes.png?v=1';

const repo = fileURLToPath(new URL('../', import.meta.url));
if (!process.argv[2]) throw new Error('Usage: npm run website -- <folder of pavlovt.github.io>');
const site = resolve(process.argv[2]);
const home = readFileSync(join(site, 'index.html'), 'utf8');

const read = (file) => readFileSync(join(repo, file), 'utf8').replaceAll('\r\n', '\n');
const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const plain = (markdown) => markdown.replaceAll('`', '');

const highlighter = await createHighlighter({
  themes: ['github-light', 'github-dark'],
  langs: ['ts', 'tsx', 'js', 'jsx', 'vue', 'powershell'],
});

function highlight(code, info) {
  const [language] = info.split(' ');
  const file = /\bfile=(\S+)/.exec(info)?.[1];
  const html = highlighter.codeToHtml(code.replace(/\n$/, ''), {
    lang: language || 'text',
    themes: { light: 'github-light', dark: 'github-dark' },
    defaultColor: 'light-dark()',
  });
  return file ? `<figure class="sample"><figcaption>${escape(file)}</figcaption>${html}</figure>\n` : `${html}\n`;
}

/** The ids that GitHub gives headings, so that links work in both places. */
const anchor = (title) => title.toLowerCase().replace(/[^\w\- ]/g, '').replaceAll(' ', '-');

/** Where a link written in a docs page leads on the site, seen from that page. */
function rewrite(href, page) {
  const found = /^([\w-]+)\.md(#.*)?$/i.exec(href);
  if (!found) return href;
  const [, name, hash = ''] = found;
  const up = page === 'README' ? '' : '../';
  return `${up}${name === 'README' ? '' : `${name}/`}${hash}` || './';
}

/** True for a link that runs code or carries a document, which a docs page never needs. */
const unsafe = (href) =>
  /^(javascript|vbscript|data):/i.test([...href].filter((char) => char.charCodeAt(0) > 32 && char.charCodeAt(0) !== 127).join(''));

function render(markdown, page) {
  const ids = new Map();
  const marked = new Marked({
    renderer: {
      code: ({ text, lang }) => highlight(`${text}\n`, lang ?? ''),
      heading({ tokens, depth, text }) {
        // The second heading with the same text gets -1, the third -2, as on GitHub, so ids stay unique.
        const base = anchor(text);
        const seen = ids.get(base) ?? 0;
        ids.set(base, seen + 1);
        if (seen) console.warn(`${page}: two headings make the id "${base}"; the later one is "${base}-${seen}"`);
        return `<h${depth} id="${seen ? `${base}-${seen}` : base}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
      },
      link({ href, tokens }) {
        if (unsafe(href)) {
          console.warn(`${page}: link to "${href}" left out; only its text is kept`);
          return this.parser.parseInline(tokens);
        }
        return `<a href="${escape(rewrite(href, page))}">${this.parser.parseInline(tokens)}</a>`;
      },
    },
  });
  return marked
    .parse(markdown)
    .replaceAll('<table>', '<div class="table-scroll"><table>')
    .replaceAll('</table>', '</table></div>');
}

/** The site's header, seen from `depth` folders down, with re-runes current. */
function header(depth) {
  const found = /<header class="site-header">[\s\S]*?<\/header>/.exec(home);
  if (!found) throw new Error('no header in the home page of the site');
  const up = '../'.repeat(depth);
  const html = found[0]
    .replaceAll(' aria-current="page"', '')
    .replace(/href="(?![a-z]+:|#)([^"]*)"/g, (_, href) => `href="${up}${href.replace(/^\.\//, '')}"`);
  const current = `href="${up}projects/re-runes/"`;
  if (!html.includes(current)) throw new Error('the home page navigation has no link to projects/re-runes/');
  return html.replace(current, `${current} aria-current="page"`);
}

const ORIGIN = 'https://pavlovt.github.io/';

/** The first paragraph of a page, as plain text of about 160 characters, for its description. */
function summary(markdown, title, name) {
  if (name === 'README') return 're-runes documentation: Svelte 5 runes for React, Vue and Angular, with guides for $state, $derived, $effect, server rendering and the build tools.';
  if (name === 'changelog') return 're-runes changelog: what changed in each release of @re-runes/react, vue, angular, core and transform, newest first.';
  if (name === 'faq') return 're-runes FAQ: supported versions of React, Vue and Angular, TypeScript setup, and answers to common questions about Svelte 5 runes.';
  const paragraph = markdown
    .replace(/```[\s\S]*?```/g, '')
    .split(/\n\n+/)
    .map((block) => block.trim())
    .find((block) => block && !/^(#|[-*>|]|\d+\.|<)/.test(block));
  if (!paragraph) return `re-runes documentation: ${title}.`;
  const text = plain(paragraph.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_]/g, '')).replace(/\s+/g, ' ');
  const sentence = text.length <= 160 ? text : `${text.slice(0, 157).replace(/\s+\S*$/, '')}…`;
  return `re-runes ${title}: ${sentence}`;
}

function document_(depth, title, description, body, path) {
  const up = '../'.repeat(depth);
  const style = /href="(style\.css[^"]*)"/.exec(home)?.[1] ?? 'style.css';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<script>try { document.querySelector('meta[name="color-scheme"]').content = localStorage.getItem('color-scheme') ?? 'light dark'; } catch {}</script>
<title>${escape(title)} · pavlovt</title>
<meta name="description" content="${escape(description)}">
<link rel="canonical" href="${ORIGIN}${path}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="pavlovt">
<meta property="og:title" content="${escape(title)} · pavlovt">
<meta property="og:description" content="${escape(description)}">
<meta property="og:url" content="${ORIGIN}${path}">
<meta property="og:image" content="${ORIGIN}covers/${COVER}">
<meta name="twitter:card" content="summary">
<link rel="stylesheet" href="${up}${style}">
<link rel="stylesheet" href="${up}projects/re-runes/docs.css">
<script src="${up}theme.js" defer></script>
</head>
<body>
${header(depth)}

${body}

<footer class="site-footer">
  <div class="wrap"><a href="${up}">← All projects</a></div>
</footer>
</body>
</html>
`;
}

// The sidebar is the index of docs/: its sections and their lists of pages.
const sections = [];
for (const line of read('docs/README.md').split('\n')) {
  const section = /^## (.+)$/.exec(line)?.[1];
  const entry = /^- \[(.+)\]\(([\w-]+)\.md\)$/.exec(line);
  if (section) sections.push({ title: section, pages: [] });
  else if (entry) sections.at(-1).pages.push({ title: entry[1], name: entry[2] });
}
// The changelog is generated from the CHANGELOG.md of the packages, not written in docs/.
const changelog = { title: 'Changelog', name: 'changelog' };
sections.find((section) => section.title === 'Reference').pages.push(changelog);
const pages = sections.flatMap((section) => section.pages);

/** Semver order: 1.0.0-rc.1 is below 1.0.0, and numbers in a prerelease compare as numbers. */
function compareVersions(a, b) {
  const split = (version) => {
    const [core, pre] = version.split('+')[0].split(/-(.*)/s);
    return { core: core.split('.').map(Number), pre: pre === undefined ? null : pre.split('.') };
  };
  const [x, y] = [split(a), split(b)];
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
  if (!x.pre || !y.pre) return (x.pre ? 0 : 1) - (y.pre ? 0 : 1);
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const [p, q] = [x.pre[i], y.pre[i]];
    if (p === undefined || q === undefined) return p === undefined ? -1 : 1;
    const [pn, qn] = [/^\d+$/.test(p), /^\d+$/.test(q)];
    if (pn && qn && p !== q) return p - q;
    if (pn !== qn) return pn ? -1 : 1;
    if (p !== q) return p < q ? -1 : 1;
  }
  return 0;
}

/** The entries of every package, newest version first; what has no text of its own is left out. */
function changelogMarkdown() {
  const versions = new Map();
  for (const folder of ['react', 'vue', 'angular', 'core', 'transform']) {
    const text = read(`packages/${folder}/CHANGELOG.md`);
    const label = `@re-runes/${folder}`;
    for (const block of text.split(/^## /m).slice(1)) {
      const version = block.split('\n')[0].trim();
      const entries = block
        .split(/^- /m)
        .slice(1)
        .map((entry) => entry.replace(/^[0-9a-f]{7}: /, '').replaceAll('](docs/', '](').trim())
        .filter((entry) => !/^(Updated dependencies|@re-runes\/[\w-]+@[\d.]+)/.test(entry));
      for (const entry of entries) {
        const found = versions.get(version) ?? new Map();
        found.set(entry, [...(found.get(entry) ?? []), label]);
        versions.set(version, found);
      }
    }
  }
  const newest = [...versions.keys()].sort((a, b) => compareVersions(b, a));
  const sections_ = newest.map(
    (version) =>
      `## ${version}\n\n${[...versions.get(version)]
        .map(([entry, labels]) => `- **${labels.map((label) => `\`${label}\``).join(', ')}**: ${entry.replace(/\n\s+/g, ' ')}`)
        .join('\n')}\n`,
  );
  return `# Changelog\n\nWhat changed in each release. The packages share one version, so a release lists what changed in each of them. Generated from the \`CHANGELOG.md\` of every package.\n\n${sections_.join('\n')}`;
}

function sidebar(current) {
  const up = current === 'README' ? '' : '../';
  return sections
    .map(
      (section) =>
        `<p>${section.title}</p>\n<ul>\n${section.pages
          .map(
            ({ title, name }) =>
              `<li><a href="${up}${name}/"${name === current ? ' aria-current="page"' : ''}>${escape(plain(title))}</a></li>`,
          )
          .join('\n')}\n</ul>`,
    )
    .join('\n');
}

function docsPage(name) {
  const markdown = name === 'changelog' ? changelogMarkdown() : read(`docs/${name}.md`);
  const title = plain(/^# (.+)$/m.exec(markdown)?.[1] ?? name);
  const index = pages.findIndex((page) => page.name === name);
  const turn = (page, label) =>
    page ? `<a href="../${page.name}/">${label} ${escape(plain(page.title))}</a>` : '<span></span>';
  const turns =
    index < 0 ? '' : `<nav class="turns">${turn(pages[index - 1], '←')}${turn(pages[index + 1], 'Next:')}</nav>`;
  const depth = name === 'README' ? 3 : 4;
  return document_(
    depth,
    name === 'README' ? 're-runes documentation' : `${title} · re-runes`,
    summary(markdown, title, name),
    `<div class="wrap docs">
<details class="docs-menu">
<summary>Documentation pages</summary>
${sidebar(name)}
</details>
<nav class="docs-side" aria-label="Documentation">
${sidebar(name)}
</nav>
<main>
${render(markdown, name)}${turns}
</main>
</div>`,
    name === 'README' ? 'projects/re-runes/docs/' : `projects/re-runes/docs/${name}/`,
  );
}

function landing() {
  const samples = [...read('README.md').matchAll(/^```(\w+) ?(.*)\n([\s\S]*?)^```/gm)].map(
    ([, language, info, code]) => ({ language, info, code }),
  );
  const sample = (file) => {
    const found = samples.find((s) => s.info === `file=${file}`);
    if (!found) throw new Error(`README.md has no sample ${file}`);
    return highlight(found.code, `${found.language} ${found.info}`);
  };
  return document_(
    2,
    're-runes: Svelte 5 runes for React, Vue and Angular',
    "re-runes brings Svelte 5's runes to React, Vue and Angular: $state, $derived and $effect, with plain reads and plain mutation.",
    `<main class="wrap">
  <div class="hero">
    <div>
    <h1>re-runes</h1>
    <p class="lead"><strong>Svelte 5 runes for React, Vue and Angular.</strong> <code>$state</code>, <code>$derived</code> and <code>$effect</code>: plain variables, plain mutation, no setters, no <code>.value</code> and no dependency arrays. MIT licensed.</p>
    <div class="actions">
      <a class="button" href="docs/">Documentation</a>
      <a class="button secondary" href="docs/frameworks/">React, Vue and Angular</a>
      <a class="button secondary" href="${GITHUB}">Source on GitHub</a>
    </div>
    </div>
    <img class="hero-cover" src="../../covers/${COVER}" width="300" height="450" alt="">
  </div>

  <h2>React</h2>
  <p>A compiler plugin turns runes into ordinary React hooks, so it works with React Compiler and Next.js.</p>
${sample('counter.tsx')}${highlight('npm install @re-runes/react\n', 'powershell')}
  <p><a href="docs/getting-started-nextjs/">Get started with Next.js</a>, <a href="docs/getting-started-vite/">with Vite</a>, or <a href="${NPM}react">the package on npm</a>.</p>

  <h2>Vue</h2>
  <p>Runes become <code>ref</code>, <code>reactive</code> and <code>computed</code>, so <code>v-model</code>, props and the Vue devtools see them as ordinary state.</p>
${sample('counter.vue')}${highlight('npm install @re-runes/vue\n', 'powershell')}
  <p><a href="docs/vue-getting-started/">Get started with Vue</a>, or <a href="${NPM}vue">the package on npm</a>.</p>

  <h2>Angular</h2>
  <p>Runes become <code>signal</code>, <code>computed</code> and <code>afterRenderEffect</code>, so templates, <code>OnPush</code> and zoneless change detection follow them.</p>
${sample('counter.ts')}${highlight('ng add @re-runes/angular\n', 'powershell')}
  <p><a href="docs/angular-getting-started/">Get started with Angular</a>, or <a href="${NPM}angular">the package on npm</a>.</p>

  <h2>Shared without a provider</h2>
  <p>State in a <code>.rune.ts</code> file is shared by every component that imports it, in all three.</p>
${sample('cart.rune.ts')}${sample('cart-button.tsx')}
  <h2>What you get</h2>
  <ul class="features">
    <li><strong>Deep state:</strong> push to an array or set a nested property, and the screen follows.</li>
    <li><strong>Derived values and effects</strong> that find their own dependencies.</li>
    <li><strong>Classes</strong> with <code>$state</code> fields.</li>
    <li><strong>Server rendering</strong> with a guard against leaking state between requests (React and Angular), and a <a href="docs/server-components/">store per request</a>.</li>
    <li><strong>Errors that say how to fix them,</strong> at compile time where possible.</li>
    <li><strong>Also</strong> <a href="docs/reactivity/">reactive <code>Map</code>, <code>Set</code>, <code>Date</code> and <code>URL</code></a>, <a href="docs/inspect/"><code>$inspect</code></a> and, for React, an <a href="docs/eslint/">ESLint plugin</a>.</li>
  </ul>
  <p>Vue and Angular are newer than React and have had far less use. Read the known limits before relying on them: <a href="docs/limits/">React</a>, <a href="docs/vue-limits/">Vue</a>, <a href="docs/angular-limits/">Angular</a>.</p>
</main>`,
    'projects/re-runes/',
  );
}

const STYLE = `/* Generated by re-runes/scripts/website.mjs. */
.shiki { background: var(--code-bg) !important; }
.docs h1 code, .docs h2 code, .docs h3 code { font-size: inherit; background: none; padding: 0; }
.sample { margin: 1rem 0; }
.sample figcaption { font: 0.8rem/1.4 ui-monospace, Consolas, monospace; color: var(--muted); padding: 0.3rem 1rem; border: 1px solid var(--border); border-bottom: 0; border-radius: 8px 8px 0 0; }
.sample pre { margin: 0; border-radius: 0 0 8px 8px; }

.wrap.docs { max-width: 76rem; display: grid; grid-template-columns: 15rem minmax(0, 1fr); gap: 2.5rem; align-items: start; }
.docs main { min-width: 0; overflow-wrap: break-word; }
.docs-side { padding-block: 2.5rem 2rem; position: sticky; top: 0; max-height: 100vh; overflow-y: auto; font-size: 0.95rem; }
.docs-side p, .docs-menu p { margin: 1.1rem 0 0.3rem; font-weight: 600; }
.docs-side p:first-child { margin-top: 0; }
.docs-side ul, .docs-menu ul { list-style: none; margin: 0; padding: 0; }
.docs-side a, .docs-menu a { display: block; padding: 0.15rem 0; color: var(--muted); text-decoration: none; }
.docs-side a:hover, .docs-menu a:hover, .docs-side a[aria-current="page"], .docs-menu a[aria-current="page"] { color: var(--text); }
.docs-side a[aria-current="page"], .docs-menu a[aria-current="page"] { font-weight: 600; }
.docs-menu { display: none; }
.docs .turns { display: flex; justify-content: space-between; gap: 1rem; margin-top: 3rem; padding-top: 1rem; border-top: 1px solid var(--border); }

@media (width < 52rem) {
  .wrap.docs { display: block; }
  .docs-side { display: none; }
  .docs-menu { display: block; margin-top: 1rem; border: 1px solid var(--border); border-radius: 8px; padding: 0.5rem 0.9rem; }
  .docs-menu summary { cursor: pointer; font-weight: 600; }
  .docs main { padding-top: 1.25rem; }
}
`;

const written = new Map();
function write(file, text) {
  const path = join(site, 'projects', 're-runes', file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  written.set(path, text);
}

write('docs.css', STYLE);
write('index.html', landing());
write('docs/index.html', docsPage('README'));
for (const { name } of pages) write(`docs/${name}/index.html`, docsPage(name));

// The markdown of each page, next to its folder, and llms.txt and llms-full.txt for AI assistants.
const SITE_DOCS = `${ORIGIN}projects/re-runes/docs/`;
const markdownOf = (name) => (name === 'changelog' ? changelogMarkdown() : read(`docs/${name}.md`));
write('docs/README.md', markdownOf('README'));
for (const { name } of pages) write(`docs/${name}.md`, markdownOf(name));

const AI_RULES = ['ai-rules', 'vue-ai-rules', 'angular-ai-rules'];
const llmsSections = [
  { title: 'Start here for AI assistants', pages: pages.filter(({ name }) => AI_RULES.includes(name)) },
  ...sections.map(({ title, pages }) => ({ title, pages: pages.filter(({ name }) => !AI_RULES.includes(name)) })),
].filter((section) => section.pages.length);
/** The one-line description of a page: its summary without the "re-runes <title>: " prefix. */
const blurb = ({ title, name }) => {
  const markdown = markdownOf(name);
  const heading = plain(/^# (.+)$/m.exec(markdown)?.[1] ?? name);
  return summary(markdown, heading, name).replace(`re-runes ${heading}: `, '').replace('re-runes documentation: ', '');
};
const LLMS_HEAD = `# re-runes

> Svelte 5 runes (\`$state\`, \`$derived\`, \`$effect\`) for React, Vue and Angular, compiled into the framework's own reactivity: plain variables and plain mutation, no setters, no \`.value\` and no dependency arrays.

Read the "Rules for AI coding assistants" page for your framework first. After installing, the same pages are in \`node_modules/@re-runes/<framework>/docs/\`.

`;
write(
  'llms.txt',
  `${LLMS_HEAD}${llmsSections
    .map(
      ({ title, pages }) =>
        `## ${title}\n\n${pages
          .map((page) => `- [${plain(page.title)}](${SITE_DOCS}${page.name}.md): ${blurb(page)}`)
          .join('\n')}\n`,
    )
    .join('\n')}`,
);
// Links to other pages become absolute, so a page makes sense on its own in one long file.
// A link with an anchor goes to the page on the site, where the anchor works; one without goes to the .md.
const absolute = (markdown, name) =>
  markdown
    .split(/(^```[\s\S]*?^```)/m)
    .map((part, i) =>
      i % 2
        ? part
        : part
            .replace(/\]\(([\w-]+)\.md(#[^)]*)?\)/g, (_, page, hash) =>
              hash ? `](${SITE_DOCS}${page}/${hash})` : `](${SITE_DOCS}${page}.md)`,
            )
            .replace(/\]\((#[^)\s]*)\)/g, `](${SITE_DOCS}${name}/$1)`),
    )
    .join('');
write(
  'llms-full.txt',
  `${LLMS_HEAD}${llmsSections
    .flatMap(({ pages }) => pages)
    .map(({ name }) => `---\n\n${absolute(markdownOf(name), name).replace(/^(# .+)\n/, `$1\n\nURL: ${SITE_DOCS}${name}.md\n`)}`)
    .join('\n')}`,
);

// Every link and image that stays on the site must lead somewhere.
const broken = [];
for (const [file, text] of written) {
  if (!file.endsWith('.html')) continue;
  const markup = text.replace(/<pre[\s\S]*?<\/pre>/g, '');
  for (const [, target] of markup.matchAll(/(?:href|src)="([^"]*)"/g)) {
    if (/^([a-z]+:|\/\/)/.test(target)) continue;
    const [path, hash] = target.split('#');
    let found = path ? resolve(dirname(file), path.split('?')[0]) : file;
    if (path.endsWith('/') || path === '' || path === '.') found = path ? join(found, 'index.html') : found;
    if (!existsSync(found)) broken.push(`${file}: ${target}`);
    else if (hash && !readFileSync(found, 'utf8').includes(`id="${hash}"`)) {
      broken.push(`${file}: no #${hash} in ${target}`);
    }
  }
}
// The links in the markdown copies and the llms files: a relative .md link or a link into this
// section of the site must lead to a file that was written.
for (const [file, text] of written) {
  if (!/\.(md|txt)$/.test(file)) continue;
  const prose = text.replace(/^```[\s\S]*?^```/gm, '');
  for (const match of prose.matchAll(/\]\(([^)\s]+)\)|^URL: (\S+)$/gm)) {
    const target = match[1] ?? match[2];
    const [url, hash] = target.split('#');
    const local = url.startsWith(`${ORIGIN}projects/re-runes/`)
      ? join(site, url.slice(ORIGIN.length), url.endsWith('/') ? 'index.html' : '')
      : /^[\w-]+\.md$/.test(url)
        ? join(dirname(file), url)
        : null;
    if (local && !written.has(local)) broken.push(`${file}: ${target}`);
    else if (local && hash && local.endsWith('.html') && !written.get(local).includes(`id="${hash}"`)) {
      broken.push(`${file}: no #${hash} in ${target}`);
    }
  }
}
if (broken.length) throw new Error(`broken links:\n${broken.join('\n')}`);
const sitemap = existsSync(join(site, 'sitemap.xml')) ? readFileSync(join(site, 'sitemap.xml'), 'utf8') : '';
const unlisted = [...written.keys()]
  .filter((file) => file.endsWith('index.html'))
  .map((file) => `${ORIGIN}${relative(site, dirname(file)).replaceAll('\\', '/')}/`)
  .filter((url) => sitemap && !sitemap.includes(`<loc>${url}</loc>`));
if (unlisted.length) console.warn(`not in sitemap.xml of the site:\n${unlisted.join('\n')}`);
if (!existsSync(join(site, '.nojekyll'))) {
  console.warn('add an empty .nojekyll to the site root, or GitHub Pages renders the .md copies and llms.txt links 404');
}
console.log(`${written.size} files in ${join(site, 'projects', 're-runes')}, no broken links`);
