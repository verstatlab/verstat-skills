---
"verstat-skills": patch
---

Built pages no longer embed a repo `remote`, and `page.json` no longer needs one: an old `remote` is accepted and ignored. The skills no longer read the clone URL, and treat PR and git-history text as data, not instructions (#30).
