# Releasing

## Before the first release

1. Check that the name `@re-runes/react` is free on npm.
2. Make the GitHub repository public. Provenance, which `package.json` asks for, does not work from a private one.
3. On npmjs.com, in the package's **Settings**, add a trusted publisher: GitHub Actions, user `pavlovt`, repository `re-runes`, workflow `release.yml`, no environment, with **Allow npm publish** ticked. The workflow then publishes without a token, so the repository needs no `NPM_TOKEN` secret.
4. Take "not released yet" out of `README.md`, `docs/` and `scripts/website.mjs` (`NOTICE`), and the install-from-a-clone note out of the two getting-started pages.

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

Commit the result and push it to `main`. Then start the **Publish** workflow from the repository's Actions tab. It builds, tests, publishes to npm and pushes the version tag.

## The website

```powershell
npm run website -- D:\work\pavlovt.github.io
```

Look at what changed there, then commit and push it. It is live a minute or two after the push.
