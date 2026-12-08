# Validation

From the project root run `bash launch.sh test` for the stdlib HTTP suite and Node pure-function tests. Run `npm test` for just the latter. For an isolated real-browser workflow, use `python3 tests/browser_smoke.py` in a development environment with Python Playwright and Chromium installed. The browser test starts a temporary loopback server and uses a new profile. See the assertions for the exact coverage.

Reference baseline: the supplied IELTS code reported 71 Python cases, one browser case skipped with --no-browser; its seven Node suites passed. This is separate from SAT validation.

SAT checks cover MCQ and rational SPR grading, malformed imports, question versions, independent attempts, review intervals, planner defaults, calculator arithmetic, backup shape and loopback request boundaries. Browser checks cover immediate answer reload, Error Lab notes, repeats, import/export, diagnostic feedback, navigation and narrow layout. Native Windows, Firefox, assistive technology and full WCAG conformance remain unverified.
