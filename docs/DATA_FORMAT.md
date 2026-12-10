# Data contract

Import Center reads UTF-8 JSON objects with `schemaVersion: 1` and a `questions` array incrementally. It accepts large packs within the configured source limit. An item over the 2 MB resource limit fails the job with an error. Settings retains the small, versioned contributor-pack workflow (1–1,000 items, 2 MiB). The individual editor remains available.

Example bulk question:

```json
{"schemaVersion":1,"questions":[{"originalId":"my-arithmetic-001","section":"Math","domain":"Algebra","skill":"Linear equations in one variable","difficulty":"easy","type":"spr","stem":"Solve x + 6 = 13.","acceptedResponses":["7"],"explanation":{"en":"Subtract 6 from each side."}}]}
```

A graded MCQ has four distinct labeled options in A–D order and a matching `correctOptionId`. A Math SPR has at least one exact numeric key in `acceptedResponses`; fractions and decimals are graded with rational arithmetic. Original English passages, stems, choices and explanations are kept. Russian explanations and distractor rationales are optional. Explanation display falls back to English or indicates a missing source explanation. Bulk sources may have local `assets` entries of the form `{"image":"<64 hex SHA-256>","alt":"Axis labels and curve"}`; the private library must contain each PNG. Use the library backup to transfer images.

The labeled PDF adapter accepts question IDs, question numbers, labeled metadata, A–D options, explicit keys and explanations. A field value may follow its label on the next line. Source page numbers start at one. A repeated explicit ID joins a separate answer fragment. Complex page layout, missing keys and unsupported formats stay in the review queue. Freeform page text may require manual field correction. The adapter has been tested on original synthetic documents. A representative real Student Question Bank export is still needed to verify layout coverage.

The taxonomy contains four Math domains with 19 skills and four Reading and Writing domains with 10 skills. Stable domain and skill keys are defined in `web/data/category-ids.json`. Legacy display labels remain valid. Known aliases map to canonical keys and unrecognized values require review. The two requested official pages returned HTTP 403 from the development environment, so direct source verification is pending. [Math classification](https://satsuite.collegeboard.org/practice/student-question-bank/math) · [Reading and Writing classification](https://satsuite.collegeboard.org/practice/student-question-bank/reading-writing)

Bulk questions use an original ID when supplied and a normalized content digest as a secondary identity. Normalization preserves Unicode exponents. Conflicting keys require explicit verification. Confirming updated text creates a revision. Exact duplicates can belong to several collections. The all-sources view uses the newest enabled revision; filtering by source uses the version in that collection. Historical versions and answer snapshots remain readable after removing the source.

Browser progress backups retain the original `app`, `version` and `state` contract. Large profile JSON parsing and validation run in a web worker (256 MiB input limit). Server-side bank backups contain the database and privately held source files. Use `library_backup.py` with the ID displayed in Settings after stopping the server. The destination for export must be new and the target library for restore must be empty.

## Dedicated full-exam pools

Use exactly one of the tags exam-first, exam-standard, or exam-challenge on each reserved question, together with its section and reviewed/published provenance. Each tag requires 27 different R&W items and 22 different Math items. Only the latest version of each id is eligible. Previously attempted items are excluded. The pool builder fixes the possible modules at setup and selects a second-module branch once per section. Tagged items stay outside ordinary learning sets. Keep unsigned drafts in the practice bank.

Older backups may omit exam. New backups include its fixed question snapshots, module history, answers, flags, timer deadlines, selected modules and phase. A four-module rehearsal uses five questions per module and ordinary practice content.
