# Releasing

## Before the first release

1. Check that the name `@re-runes/react` is free on npm.
2. Make the GitHub repository public. Provenance, which `package.json` asks for, does not work from a private one.
3. On npmjs.com, in the package's **Settings**, add a trusted publisher: GitHub Actions, user `pavlovt`, repository `re-runes`, workflow `release.yml`, no environment, with **Allow npm publish** ticked. The workflow then publishes without a token, so the repository needs no `NPM_TOKEN` secret.
4. Take "not released yet" out of `README.md`, `docs/` and `scripts/website.mjs` (`NOTICE`), and the install-from-a-clone note out of the two getting-started pages.

## A new package

Every package of the repository (`packages/*`) is public and shares one version with the others: `.changeset/config.json` puts them in one `fixed` group. A new package, such as `@re-runes/core`, `@re-runes/transform`, `@re-runes/vue` or `@re-runes/angular` (publish `core` and `transform` first: the others depend on them):

1. Gets `publishConfig` (`access: public`, `provenance: true`), `repository.directory`, a `README.md` and `files: ["dist"]` in its `package.json`, as `packages/core` has. `LICENSE` is copied in by its `prepack` script.
2. Is published once by hand, with `npm publish --access public` from its folder, after `npm run build` and a look at `npm pack --dry-run`. npm can set up a trusted publisher only for a package that exists.
3. Then gets the trusted publisher of step 3 above, for the same repository and workflow. Without it the Publish workflow fails at that package.

## Each release

A change that users will notice comes with a changeset: a file in `.changeset/` saying what changed. To make one:

```powershell
npx changeset
```

To release, turn the changesets into a version and a `CHANGELOG.md`:

```powershell
npx changeset version
```

```powershell
npm install
```

```powershell
npm run build
```

Build so that the tests which read `dist` see the new version (they say "run npm run build" if `dist` is from another one).

For a new minor or major version, freeze what its compilers write:

```powershell
npm run freeze
```

It writes the compiled output of the fixtures in `packages/{react,vue,angular}/test/frozen/src` to a folder named after the version, and runs the frozen tests over every folder. Those folders are what holds the promise that code compiled by an earlier version runs on a later runtime, so a folder that exists is never changed or deleted: a test that fails on an old folder is a breaking change of the runtime. A patch version needs no folder, unless it changed what the compiler writes.

Commit the result and push it to `main`. Then start the **Publish** workflow from the repository's Actions tab. It builds, tests, publishes every package whose version is not on npm yet, and pushes the version tags (one for each package).

## The website

```powershell
npm run website -- D:\work\pavlovt.github.io
```

The changelog page is generated from the `CHANGELOG.md` of the packages, so run this step after `changeset version`.

Look at what changed there, then commit and push it. It is live a minute or two after the push.
