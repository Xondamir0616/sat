# Reference audit

The SAT checkout started empty. The supplied IELTS archive is the reference. Its README, analysis and launcher describe a stdlib server and browser ES modules. We reuse the palette tokens, theme registry, early theme selection and audio utility. SAT has its own loopback port, storage and hash routes. The keyboard flow, dashboard, error history and local browser test strategy adapt the original patterns.

The IELTS examiner, essay analysis, typing drills, answer matching, band estimates and writing datasets are specific to writing instruction. SAT uses discrete answer keys, exact rational arithmetic and first-exposure statistics. The Windows packager uses an explicit file allowlist. No legacy model credentials or server endpoints are needed.

## Storage and routing

The browser owns learner progress. IndexedDB v3 migrates the v1 profile inside the upgrade transaction. Imported single-question versions and attempts have separate stores. New or replaced rows are written in the same transaction as the cursor, marks and error journal. The active practice question list is stored once per selection. Reloads and other tabs use the committed revision. Historical attempts, errors and fixed exam forms retain their question snapshots. Timers use absolute deadlines and analytics use independent attempts.

The loopback Python server owns each bulk library. A random browser-profile identifier selects its private directory outside the application. SQLite WAL holds sources, page checkpoints, drafts, immutable question revisions, membership, PNG assets and an FTS5 index. Uploaded documents are SHA-256-named private files. SQLite lets an isolated worker commit progress after the tab closes and lets the browser fetch metadata in pages and full questions by revision. Enabled collections supply practice, diagnosis, skill lessons and rehearsal. Dedicated full-exam pools still require explicitly tagged and reviewed material. Removing membership preserves referenced revisions.

Uploads stream in 1 MiB chunks. Two isolated extraction processes can run concurrently. PDF jobs checkpoint every eight pages and JSON jobs every 64 items. A restarted JSON worker replays file parsing to its checkpoint. PDF grouping uses disk-backed fragments and explicit IDs, including repeated IDs on separate answer pages. Unlabeled answers stay in review. Worker leases prevent stale processes from committing after a restart. Pausing stops the worker and preserves the last committed batch. A loopback host check and explicit same-origin POST check protect mutations. Bulk API requests also require the browser’s private library header.

The vendored pypdf reader supports incremental page access, Unicode text extraction and graphics operator inspection. It keeps a PDF object cache, so unusually complex documents can hit the memory limit. Complex Math, layout-sensitive R&W, image-only pages and unknown fields require review. Optional Poppler rasterizes a single source page. Optional Tesseract returns a transcription for manual comparison. Neither system binary is bundled. For the five-column export, the importer can rasterize the prompt from a single page when Poppler locates the same question ID, question heading, explicit answer with matching key, and rationale in order. Multiple-choice bands also require the four choice labels in order. The crop ends above the answer. Both automatic crops and manually reviewed crops can be previewed before publication and are stored by PNG hash. Text and OCR output are rendered as plain text.

| Runtime setting | Default | Purpose |
| --- | --- | --- |
| `SAT_LIBRARY_DIR` | `$XDG_DATA_HOME/sat-training-lab`, `~/.local/share/sat-training-lab` or Windows LocalAppData | Private storage root outside the project |
| `SAT_IMPORT_MAX_MIB` | 512 | Maximum bytes per uploaded source, in MiB |
| `SAT_IMPORT_MEMORY_MIB` | 1024 | Per-worker allocation cap on Linux and Windows |
| `SAT_IMPORT_STALL_SECONDS` | 180 | Time since last checkpoint before stopping a worker |

Uploads reserve a 64 MiB free-space margin. The supervisor stops processing below 32 MiB free. Source documents remain available for review or retry. Upload failures discard their temporary files, and removing the last job referencing a source removes the original. Private library backups use SQLite’s online backup API and incremental file copies. Restores verify the schema, database integrity and document hashes in a staging directory before publishing into an empty library.

main.js loads view modules on demand and cancels view listeners and timers during navigation. Content from question packs is rendered with DOM text nodes. The server exposes only web/ and accepts same-origin local requests. Same-origin POST endpoints support text-only PDF extraction and an opt-in local Ollama explanation. PDF extraction runs in a time-limited child process; server/vendor/pdf-reader.zip contains pypdf 6.21.4 (BSD-3-Clause), typing_extensions 4.16.0 and both distributions’ licenses. packaging/vendor_pdf.py reproduces the archive from the pinned distributions. Tests use isolated browser profiles.
