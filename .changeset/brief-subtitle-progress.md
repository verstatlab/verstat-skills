---
"verstat-skills": major
---

An explain-pr page's brief shows only the stats line under its heading: `verstat validate` rejects a `subtitle` on a brief with `pr`, and the reading progress no longer sits inside the stats line — it is shown in the left rail, or on its own line in the brief where the rail is hidden (#21). A PR brief built before this release that has a `subtitle` no longer validates: remove the `subtitle` or move its text to the brief's `note`.
