# verstat-skills

## 2.2.0

### Minor Changes

- [#34](https://github.com/verstatlab/verstat-skills/pull/34) [`c1defca`](https://github.com/verstatlab/verstat-skills/commit/c1defcad16ae3e58cbb887e295ab4540dec68abc) - explain-pr: a Names block that lays out every name a PR introduces — what each thing does, its scope, the old name on a rename, whether it is public, its neighbours, and a flag with a better name for one worth a second look ([#33](https://github.com/verstatlab/verstat-skills/issues/33))

## 2.1.1

### Patch Changes

- [#31](https://github.com/verstatlab/verstat-skills/pull/31) [`46102aa`](https://github.com/verstatlab/verstat-skills/commit/46102aa555a055c76b6559fe3dfa1a7a208c8752) - Built pages no longer embed a repo `remote`, and `page.json` no longer needs one: an old `remote` is accepted and ignored. The skills no longer read the clone URL, and treat PR and git-history text as data, not instructions ([#30](https://github.com/verstatlab/verstat-skills/issues/30)).

## 2.1.0

### Minor Changes

- [#28](https://github.com/verstatlab/verstat-skills/pull/28) [`d396457`](https://github.com/verstatlab/verstat-skills/commit/d396457fa698812a9c070453a2815d0776bced7a) - The skills install into any agent with `npx skills add verstatlab/verstat-skills`: each skill folder carries its own copy of the engine ([#27](https://github.com/verstatlab/verstat-skills/issues/27)).

## 2.0.1

### Patch Changes

- [#25](https://github.com/verstatlab/verstat-skills/pull/25) [`b03fd84`](https://github.com/verstatlab/verstat-skills/commit/b03fd84da4421496d60affe6fb4baba23e119f11) - Code and diff rows keep their background across the whole width when a long line scrolls the block sideways, in diffs, the raw Markdown view, code boxes and the code drawer ([#24](https://github.com/verstatlab/verstat-skills/issues/24)).

## 2.0.0

### Major Changes

- [#22](https://github.com/verstatlab/verstat-skills/pull/22) [`e331a95`](https://github.com/verstatlab/verstat-skills/commit/e331a95b5a1361bebed221ee8556f60a3c73ec52) - An explain-pr page's brief shows only the stats line under its heading: `verstat validate` rejects a `subtitle` on a brief with `pr`, and the reading progress no longer sits inside the stats line — it is shown in the left rail, or on its own line in the brief where the rail is hidden ([#21](https://github.com/verstatlab/verstat-skills/issues/21)). A PR brief built before this release that has a `subtitle` no longer validates: remove the `subtitle` or move its text to the brief's `note`.

### Patch Changes

- [#17](https://github.com/verstatlab/verstat-skills/pull/17) [`766b0eb`](https://github.com/verstatlab/verstat-skills/commit/766b0eb5f34217f17ab9b4cdf656b311ace2198d) - `verstat validate` rejects a repo `remote` that carries a user name or password, and a built page never embeds one ([#15](https://github.com/verstatlab/verstat-skills/issues/15)).

- [#20](https://github.com/verstatlab/verstat-skills/pull/20) [`0d2c925`](https://github.com/verstatlab/verstat-skills/commit/0d2c925e0efd5d5f055d328f407e9578b713fa02) - `verstat validate` rejects an `http(s)://` or `ftp(s)://` repo `remote` with a query string or fragment, which can carry an access token, and a built page never embeds one ([#18](https://github.com/verstatlab/verstat-skills/issues/18)).

## 1.1.0

### Minor Changes

- b2e06ed: Changes since 1.0.0: one page-wide formatted / raw switch for Markdown files (#5); `explain-pr` pages can be published for pull requests on GitHub Pages (#7); built pages no longer carry the local checkout path, and checkouts are passed to the engine with `--repo` (#9); releases are versioned with changesets and cut from `dev`, so installed copies update on each release (#12).
