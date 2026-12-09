# Reference audit

The SAT checkout started empty. The supplied IELTS archive is the reference. Its README, analysis and launcher describe a stdlib server and browser ES modules. We reuse the palette tokens, theme registry, early theme selection and audio utility. SAT has its own loopback port, storage and hash routes. The keyboard flow, dashboard, error history and local browser test strategy adapt the original patterns.

The IELTS examiner, essay analysis, typing drills, answer matching, band estimates and writing datasets are specific to writing instruction. SAT uses discrete answer keys, exact rational arithmetic and first-exposure statistics. The Windows packager uses an explicit file allowlist. No legacy model credentials or server endpoints are needed.

## Storage and routing

The first release stores one versioned profile in the IndexedDB profile store. Each mutation reads the latest profile and writes its new value in one transaction. The attempt, error record and session cursor therefore share a commit. Timed and diagnostic sets reveal answers at completion. A per-tab pending-answer record covers the interval between a keystroke and an IndexedDB commit when reloading. Deadline expiry uses absolute time. The active-time estimate samples visible time, truncating long gaps after sleep. Analytics exclude retries and hints. Profile-wide writes are a deliberate simplification for small local banks. Split attempts and question versions into indexed stores before scaling to large histories.

main.js loads view modules on demand and cancels view listeners and timers during navigation. Content from question packs is rendered with DOM text nodes. The server exposes only web/ and accepts same-origin local requests. Same-origin POST endpoints support text-only PDF extraction and an opt-in local Ollama explanation. PDF extraction runs in a time-limited child process; server/vendor/pdf-reader.zip contains pypdf 6.21.4 (BSD-3-Clause), typing_extensions 4.16.0 and both distributions’ licenses. packaging/vendor_pdf.py reproduces the archive from the pinned distributions. Tests use isolated browser profiles.
