# Validation

From the project root run `bash launch.sh test` for the stdlib HTTP suite and Node pure-function tests. Run `npm test` for just the latter. For an isolated real-browser workflow, use `python3 tests/browser_smoke.py` in a development environment with Python Playwright and Chromium installed. The browser test starts a temporary loopback server and uses a new profile. See the assertions for the exact coverage.

Reference baseline: the supplied IELTS code reported 71 Python cases, one browser case skipped with --no-browser; its seven Node suites passed. This is separate from SAT validation.

SAT checks cover MCQ and rational SPR grading, malformed imports, question versions, independent attempts, review intervals, planner defaults, calculator arithmetic, backup shape and loopback request boundaries. Browser checks cover immediate answer reload, Error Lab notes, repeats, import/export, diagnostic feedback, navigation and narrow layout. Native Windows, Firefox, assistive technology and full WCAG conformance remain unverified.

Run `python3 tests/exam_browser.py` for full-screen Math practice, answer and flag recovery, the four-module rehearsal and PDF-to-bank authoring in a clean Chromium profile. Node tests exercise both full-form branches using test-only pools. The AI transport is tested with a mocked local model response.

## Bulk library acceptance

Run these from the project root on a development machine with Chromium and Python Playwright:

```sh
bash launch.sh test
python3 tests/browser_smoke.py
python3 tests/exam_browser.py
python3 tests/bulk_browser.py
python3 tests/bulk_benchmark.py
```

The bulk browser test seeds a v1 profile, loads the normal application, verifies the migrated attempt and bookmark, publishes a local collection, completes Smart Practice, disables and removes the collection, then restores the progress backup. With Poppler installed it also selects an answer-free page crop and loads it in practice. With Tesseract installed it checks on-demand page OCR. The Python suite covers MCQ/SPR parsing, paired passages, ambiguous visual content, source-page and key matching, missing keys, taxonomy, duplicate membership, conflicting keys, revision history, resume, SQLite snapshots and the private backup CLI.

Linux measurements on synthetic fixtures, 10 December 2026. Elapsed time includes loopback upload, extraction and publication. Memory is the sampled peak resident size of the extraction process. The native PDF renderer, browser, operating-system page cache and HTTP server are outside this measurement.

| Fixture | Processed | Added to practice | Held for review | Elapsed | Worker peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| 250.54 MiB PDF, 1,165 original synthetic Math prompts | 1,221 pages | 1,109 | 56 | 5.01 s | 63.3 MiB |
| 1.84 MiB JSON question pack | 10,000 items | 10,000 | 0 | 10.67 s | 13.8 MiB |
| 1.34 MiB PDF | 3,000 pages | 3,000 | 0 | 3.95 s | 63.5 MiB |

The first PDF contains an unused 250 MiB padding stream to exercise file transport and storage. The actual page content is simple text. The benchmark paused the worker after a committed checkpoint, resumed it and checked the final counts. It also exercised a deep catalog page and an indexed term query scoped to one collection. Differences in fonts, diagrams, scanned pages and layout can substantially change extraction quality, time and memory. These benchmark timings cover synthetic inputs on Linux. Native Windows behavior remains unverified.

The later layout regression suite covers equivalent numeric response lists, standalone choice labels, choice headings, prompt continuations, rationale-only pages and contradictory keys. The regression files are synthetic. To inspect a particular local export, reprocess the saved source, open its newest preview and expand **Why questions need review** for counts grouped by the checks that prevented publication.

## Math export and practice verification

On 10 December 2026, two full imports of the same private 92.7 MiB Math PDF on Linux processed all 1,221 pages. The file contained 1,165 distinct question IDs. Three additional answer fragments had no matching ID. The previous importer made 1,075 questions eligible and held 93 fragments. The updated importer published 1,144 distinct questions covering all 19 Math skills. The remaining 24 fragments comprised 12 numeric questions without a verified key, three multiple-choice questions without a verified key, six questions with unverified choice labels and the three unmatched answer fragments.

A clean Chromium profile opened the published collection. Its difficulty filters returned 383 easy, 393 medium and 368 hard questions. Two sets exercised a sign error on a fraction and an equivalent fractional response to a decimal key recovered from the rationale. The browser loaded the original prompt images, displayed hints, graded the entries and opened the original solution pages after submission. All network requests stayed on loopback. The private PDF and its questions are excluded from the repository.

## Reading and Writing export

On 11 December 2026 the importer processed a private 1,005-page Reading and Writing export on Linux. All 938 question IDs were published with a source image, four selectable options and an answer key. A separate check compared every option and key against the PDF text in source order. The collection contained 306 Information and Ideas, 237 Craft and Structure, 192 Expression of Ideas and 203 Standard English Conventions questions. Seven keys began on a continuation page.

A clean Chromium profile completed an eight-question diagnostic covering all four domains. Practice checks covered paired passages, underlining, student notes, a data graphic and a solution on the following page. The original-question dialog and grading were also exercised at a 390-pixel viewport. Four question crops were compared with full-page renders to check that the options were visible and the key fell outside the crop. The regression suite uses synthetic questions.

## Math baseline and explanations

`bash launch.sh test` checks the two-module domain blueprint, unique question IDs, timers, one-time grading, backup restore, and all 19 Math guides in both languages.

The clean-profile `python tests/exam_browser.py` scenario uses the built-in bank, completes both Math baseline modules, reloads between them, and checks raw results by domain. It also exercises the post-exam hint without revealing the guide solution, the Russian worked example in Skill Trainer, and the existing single-module, rehearsal and PDF-authoring flows. Set `CHROMIUM_PATH` if Chromium is installed outside PATH. Tasks and solutions added for the baseline are original editorial drafts; the checks do not establish equivalence to official SAT item difficulty or scores.

The clean-profile `python tests/review_loop_browser.py` scenario runs two Math baselines, checks that a self-reported error cause survives a reload, opens a three-question follow-up from the results, and verifies two separate entries in Analytics. It then completes the built-in Reading & Writing diagnostic and checks per-domain results and a distractor evidence explanation. `CHROMIUM_PATH` is supported.

## Numbered practice forms

Run `python3 tests/forms_integration.py` from the repository root with Node.js 22+.
The test imports two synthetic collections in a temporary SQLite library,
pages through the local HTTP catalog, fetches the selected 98 revisions and
checks grading and backup validation. It does not open your personal database.
