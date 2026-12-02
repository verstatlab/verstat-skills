# Changesets

Every pull request into `dev` adds one file here, written by `npm run changeset` (Node 22.11 or
later) or by hand: the bump level and a line for the changelog, ending with the issue number. The
release consumes these files. See [CONTRIBUTING](../CONTRIBUTING.md#changesets).

A changeset, `.changeset/<a-few-words>.md`:

```md
---
"verstat-skills": patch
---

Tables keep their side padding in tinted rows (#3).
```

Write only that line. The release puts links to the pull request and the commit in front of it in
`CHANGELOG.md`, and links the issue number.

A pull request that ships nothing to plugin users (CI, docs, tests) adds an empty one
(`npm run changeset -- --empty`):

```md
---
---
```
