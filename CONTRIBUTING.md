# Contributing

## Issues are the tracker

Every change starts as an issue: a bug report, a proposal, or a piece of planned work. One issue
describes one change: what is wrong or missing, and how to tell it is done.

## One branch and one pull request per issue

- Branch off `dev`, one branch per issue. `main` holds releases only (see [Releases](#releases)).
- Open the pull request into `dev` as a **draft** while the work is in progress and mark it ready
  for review when it is done.
- Keep the title and description short and in English. The description says what changes and ends
  with `Closes #N` for its issue. A pull request into `dev` does not close it: the changeset's line
  ends with `(#N)`, and the release pull request closes every issue its changelog names when it
  merges into `main`.
- Add a [changeset](#changesets).
- A pull request carries only its own change: no unrelated fixes, no rebuilt files that the change
  does not need.

## CI

Every pull request and every push to `main` runs [CI](.github/workflows/ci.yml):

- `npm test` on Node 18, 20 and 22 — the engine, the client contracts, every block type, and the
  check that `bin/verstat.mjs` is the current build of `src/`;
- `claude plugin validate .` — the plugin and marketplace manifests and every `SKILL.md`;
- on pull requests into `dev`, the changeset check: the pull request adds a changeset.

The `ci` check passes only when all of these pass, and `main` is protected: a pull request
merges only when `ci` is green.

## Before you push

Run the gates from [Local development](README.md#local-development):

```bash
claude plugin validate .
npm test
```

- After a change to `src/`, `client/`, `components/`, `locales/` or `vendor/`, run `npm run build`
  and commit the rebuilt `bin/verstat.mjs` and the refreshed copies in `skills/<name>/`, then run
  `npm run examples` and commit the rebuilt pages: the Pages site publishes them as committed.

## Changesets

Every pull request into `dev` adds a changeset: a file in `.changeset/` naming the bump level and a
line for the changelog. The release turns them into the next version and the `CHANGELOG.md` entry.

```bash
npm ci
npm run changeset                 # pick the level, write one line for users, ending with (#N)
npm run changeset -- --empty      # the pull request ships nothing to plugin users
```

The `changeset` command needs Node 22.11 or later; on older Node, write the file by hand in the
same format (see `.changeset/README.md`). Pick the level by what plugin users notice:

- **major** — pages built by an older version, or their `page.json`, stop validating, or the way
  the skills are invoked changes;
- **minor** — a new skill, block type or page capability;
- **patch** — everything else that ships: fixes, look, texts;
- **empty** — nothing ships: CI, docs, tests, repository tooling.

## Releases

Changes collect on `dev` and reach users in releases. Installed copies update only when the plugin's
`version` changes, so `main` never holds code under an old version.

1. Run the Release workflow on `dev`: `gh workflow run release.yml --ref dev`. It runs
   `npm run version-packages` (`changeset version`, then the version is copied into `plugin.json`
   and the marketplace entry, then `scripts/bundle.mjs` refreshes `bin/verstat.mjs` and the skill
   copies, so `skills/<name>/VERSION` carries the new version), commits `Release X.Y.Z` to `dev` and opens the pull request
   `dev → main` titled `Release X.Y.Z` with the changelog section as its description, followed by a `Closes #N`
   line for every issue the section names. Each changelog entry starts with links to the pull
   request and the commit that added its changeset, looked up on GitHub with the workflow's token;
   to run `npm run version-packages` locally, set `GITHUB_TOKEN` (e.g. `GITHUB_TOKEN=$(gh auth token)`).
   It also starts CI on that commit, since a pull request opened by a workflow starts no CI of its own.
   The workflow needs "Allow GitHub Actions to create and approve pull requests" turned on in the
   repository's Actions settings; without it, open the pull request by hand.
2. Review and merge it with a merge commit. The Release workflow then tags `vX.Y.Z`, publishes a
   GitHub Release from the changelog section, and brings `dev` level with `main`.

While the release pull request is open, merge nothing else into `dev`: it would reach `main` under
`X.Y.Z` without a changelog entry. The workflow refuses to prepare another release until that pull
request is merged or closed. If you close it instead, revert the `Release X.Y.Z` commit on `dev`
before the next run, so the version and the changelog go back to the last release.

## Pull request pages

An `explain-pr` page of a pull request can be published at
`https://verstatlab.github.io/verstat-skills/pr/<number>/` and linked from its description. Pages
live on the branch `pr-pages`, never on `main`: it shares no history with `main` and holds only
`pr/<number>/index.html`, one self-contained file per pull request. Any other file there is not
published. A page and the code it embeds are public.

1. Push the page to `pr-pages`.
2. Run the Pages workflow on `main`: `gh workflow run pages.yml --ref main`. A push to `pr-pages`
   alone publishes nothing.

Every run publishes the examples and all pull request pages together. To check the result without
deploying, stage the site into a new directory from any ref that holds the pages:

```bash
git fetch origin pr-pages
node scripts/stage-site.mjs _site FETCH_HEAD
```
