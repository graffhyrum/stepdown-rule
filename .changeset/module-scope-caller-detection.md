---
"@graffhyrum/stepdown-rule": minor
---

Detect module-scope callers, such as an `if (import.meta.main)` entry block, that call functions declared above them, and report them as stepdown violations.
