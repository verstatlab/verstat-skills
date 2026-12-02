---
"verstat-skills": patch
---

`verstat validate` rejects an `http(s)://` or `ftp(s)://` repo `remote` with a query string or fragment, which can carry an access token, and a built page never embeds one (#18).
