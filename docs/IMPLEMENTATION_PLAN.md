# Implementation plan

1. P0 — inspect the reference, isolate the SAT origin and storage, reuse palette assets. Verify the local server.
2. P1 — validate versioned questions, grade MCQ and rational inputs, persist answers. Accept when a learner can resume a question after reload.
3. P2 — record errors, schedule review, summarize first unassisted attempts and plan short sessions. Exercise the cycle in a browser.
4. P3 — separately review and partition exam content before introducing timed adaptive forms. Duplicate exposure would invalidate an independent result.
5. P4 — extend accessibility coverage, optional tutoring and packaging. The offline workflow has no model dependency.

## Delivered slice and next PR

The learning loop is implemented with 24 draft questions, 16 short lessons and eight domains. Next PR: independently review and version the starter pack, cover the rest of the official skill taxonomy, and add a reviewed single-module form with a reloadable deadline and locked results. Acceptance: documented reviewer evidence, fixed unique items, once-only expiry and a Chromium/Firefox module-completion test. After that, extend to section and full branching forms once separately reserved pools reach 81 RW and 66 Math. Remaining extensions include richer assets and rounding policies, multiple hint stages, diagnostic trend reports, exam navigation aids and opt-in AI.
