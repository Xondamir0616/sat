# Validation

From the project root run `bash launch.sh test` for the stdlib HTTP suite and Node pure-function tests. Run `npm test` for just the latter. For an isolated real-browser workflow, use `python3 tests/browser_smoke.py` in a development environment with Python Playwright and Chromium installed. The browser test starts a temporary loopback server and uses a new profile. See the assertions for the exact coverage.

Reference baseline: the supplied IELTS code reported 71 Python cases, one browser case skipped with --no-browser; its seven Node suites passed. This is separate from SAT validation.

SAT checks cover MCQ and rational SPR grading, malformed imports, question versions, independent attempts, review intervals, planner defaults, calculator arithmetic, backup shape and loopback request boundaries. Browser checks cover immediate answer reload, Error Lab notes, repeats, import/export, diagnostic feedback, navigation and narrow layout. Native Windows, Firefox, assistive technology and full WCAG conformance remain unverified.

Run `python3 tests/exam_browser.py` for full-screen Math practice, answer and flag recovery, the four-module rehearsal and PDF-to-bank authoring in a clean Chromium profile. Node tests exercise both full-form branches using test-only pools. The AI transport is tested with a mocked local model response.
