import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  validatePack,
  initial,
  grade,
  record,
  makeSession,
  stats,
  currentBank,
  recommend,
  day,
} from '../../web/js/core/model.js';
import { validateBackup } from '../../web/js/core/backup.js';
const read = (name) =>
  JSON.parse(fs.readFileSync(new URL('../../web/data/' + name + '.json', import.meta.url)));
const pack = read('questions'),
  taxonomy = read('taxonomy'),
  all = pack.questions,
  now = new Date(2026, 11, 8, 12).getTime();
test('bank spans eight domains and validates every bilingual question and key', () => {
  assert.equal(validatePack(pack, taxonomy).length, all.length);
  assert.equal(new Set(all.map((q) => q.domain)).size, 8);
  for (const q of all) assert.ok(grade(q, q.correctOptionId ?? q.acceptedResponses[0]));
});
test('reject duplicate version, broken key, wrong taxonomy, invalid asset, provenance', () => {
  for (const change of [
    (q) => (q.correctOptionId = 'Z'),
    (q) => (q.domain = 'unknown'),
    (q) => (q.provenance.reviewStatus = 'ok'),
    (q) => (q.assets = ['https://example.org']),
    (q) => (q.id = null),
  ]) {
    const p = structuredClone(pack);
    change(p.questions[0]);
    assert.throws(() => validatePack(p, taxonomy));
  }
  assert.throws(() => validatePack(pack, taxonomy, all));
  const v = { ...all[0], version: 2 };
  assert.equal(currentBank([...all, v])[0], v);
});
test('SPR uses exact rational equivalence and rejects malformed or approximate numbers', () => {
  const q = { type: 'spr', acceptedResponses: ['-1/2'] };
  for (const x of ['-.5', '-0.500', '-5/10']) assert.ok(grade(q, x));
  for (const x of ['', '0/0', '-.49', '-1 / 2', '-1+0.5', '1e2', 'Infinity'])
    assert.equal(grade(q, x), false);
});
test('idempotent submission, error intervals, hints and independent analytics', () => {
  const d = initial(),
    q = all[0];
  let t = makeSession([q], 'practice', 'a', now);
  record(d, t, 0, now);
  record(d, t, 0, now);
  assert.equal(d.attempts.length, 1);
  assert.equal(stats(d.attempts).skips, 1);
  t = makeSession([q], 'review', 'b', now);
  t.answers[0] = q.correctOptionId;
  record(d, t, 0, now);
  assert.equal(d.errors[q.id + '@1'].due, day(new Date(2026, 11, 11, 12)));
  assert.equal(stats(d.attempts).n, 1);
  t = makeSession([all[1]], 'practice', 'c', now);
  t.answers[0] = all[1].correctOptionId;
  t.hints[0] = 1;
  record(d, t, 0, now);
  assert.equal(stats(d.attempts).n, 1);
  assert.equal(d.attempts[1].isFirstExposure, false);
});
test('empty profile, actionable planner and backup rejection', () => {
  const d = initial();
  assert.equal(stats([]).median, null);
  assert.match(recommend(d, all, now)[2], /bank/);
  d.session = makeSession([all[0]], 'practice', 'a', now);
  record(d, d.session, 0, now);
  const backup = { app: 'sat-training-lab', version: 1, state: d };
  assert.deepEqual(validateBackup(structuredClone(backup), taxonomy, all), d);
  d.session.submitted[4] = true;
  assert.throws(() => validateBackup(backup, taxonomy, all));
});
test('offline calculator accepts signed operands and handles invalid operations', async () => {
  const { arithmetic } = await import('../../web/js/core/math-tools.js');
  assert.equal(arithmetic('-2', '^', '3'), -8);
  for (const args of [
    ['1', '÷', '0'],
    ['', '+', '2'],
    ['2', '?', '4'],
  ])
    assert.throws(() => arithmetic(...args));
});
