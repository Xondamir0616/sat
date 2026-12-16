import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readingDiagnostic, readingDomains } from '../../web/js/core/reading-diagnostic.js';
import { readingEvidence } from '../../web/js/views/reading-review.js';
const bundled = JSON.parse(readFileSync(new URL('../../web/data/questions.json', import.meta.url))).questions;

test('Reading diagnostic works offline and covers two per domain', () => {
  const { selected, reused } = readingDiagnostic(bundled, new Set());
  assert.equal(selected.length, 8);
  assert.equal(reused, 0);
  assert.deepEqual(selected.map((q) => q.domain), [...readingDomains, ...readingDomains]);
  assert.equal(new Set(selected.map((q) => q.id)).size, 8);
});
test('unseen comes ahead of repeats; sparse sources do not create fake coverage or repeats', () => {
  const q = bundled[0], alternative = { ...q, id: 'alternative' };
  const { selected, reused } = readingDiagnostic([q, alternative, q], new Set([q.id]));
  assert.deepEqual(selected.map((v) => v.id), [alternative.id, q.id]);
  assert.equal(reused, 1);
  assert.deepEqual(readingDiagnostic(bundled.filter((q) => q.section === 'Math'), new Set()).selected, []);
});
test('authored choices show evidence in both languages; imports use source rationale only', () => {
  const q = bundled.find((v) => v.id === 'lab-001');
  for (const lang of ['en', 'ru']) {
    const known = readingEvidence(q, 'C', lang);
    assert.ok(known.lure);
    assert.match(known.defeats, /Library visits fell/);
    assert.ok(known.key);
  }
  const imported = { ...q, sourceKind: 'pdf', distractorExplanations: {}, explanation: {
    en: 'Choice D is the best answer because the dates differ. Choice B is incorrect because the article does not mention it.',
  } };
  assert.match(readingEvidence(imported, 'B', 'ru').defeats, /article does not mention it/);
  const absent = readingEvidence(imported, 'C', 'ru');
  assert.equal(absent.defeats, '');
  assert.equal(absent.lure, undefined);
  assert.equal(absent.unavailable, true);
});
