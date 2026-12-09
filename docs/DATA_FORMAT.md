# Data contract

A pack is UTF-8 JSON with schemaVersion 1 and a questions array of 1–1000 items (file limit 2 MiB). Export a subset in Question bank for a working example. A question needs a stable ASCII id, positive integer version, exact section/domain/skill labels from taxonomy.json, difficulty, type, English stem and passage (empty string allowed), EN/RU explanations, hints, assets and provenance. This release accepts text-only assets (empty array). Provenance records author, kind, license, sourceUrl and reviewStatus. The latter is a contributor declaration. The pack importer does not certify its accuracy.

MCQ has four distinct options in A–D order, one correctOptionId and a rationale for each distractor. Math SPR uses acceptedResponses, an array of decimal, integer or fraction strings. Comparison uses exact rational arithmetic. A rounding policy must be expressed by listing each accepted rounded form. The practice input has a 24-character limit. Official grid-entry length and rounding rules are outside the current simulation.

The catalog selects the highest version of an id. Existing sessions and attempts retain a complete question snapshot. Re-importing an existing id and version rejects the whole pack. Import runs one IndexedDB transaction after preview. Personal backups have app=sat-training-lab, version=1 and a state object. Import validates the version, settings, snapshots, schedule, journal and session references before replacing a profile. Restore to the same or a compatible release with the original built-in questions.

## Dedicated full-exam pools

Use exactly one of the tags exam-first, exam-standard, or exam-challenge on each reserved question, together with its section and reviewed/published provenance. Each tag requires 27 different R&W items and 22 different Math items. Only the latest version of each id is eligible. Previously attempted items are excluded. The pool builder fixes the possible modules at setup and selects a second-module branch once per section. Tagged items stay outside ordinary learning sets. Keep unsigned drafts in the practice bank.

Older backups may omit exam. New backups include its fixed question snapshots, module history, answers, flags, timer deadlines, selected modules and phase. A four-module rehearsal uses five questions per module and ordinary practice content.
