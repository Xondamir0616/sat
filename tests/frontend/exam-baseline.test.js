import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initial } from '../../web/js/core/model.js';
import { validateBackup } from '../../web/js/core/backup.js';
import { createExam, continueExam, finishModule, mathBaselineBlueprint, mathBaselineReadiness, startExam } from '../../web/js/core/exam.js';
const data = (name) => JSON.parse(readFileSync(new URL('../../web/data/' + name + '.json', import.meta.url)));
const originals = data('questions').questions;
const fixture = mathBaselineBlueprint.flatMap(([domain, first, second], di) =>
  Array.from({length: first + second + 1}, (_, i) => {
    const q = originals.find((q) => q.domain === domain);
    return {...q, id: 'baseline-' + di + '-' + i, version: 1, tags: []};
  }));
test('Math baseline stays distinct, covers all domains, grades once, and restores from a backup', () => {
  const d = initial();
  const seen = fixture.filter((q) => q.id.startsWith('baseline-0-')).slice(0, 3);
  const attempts = seen.map((q) => ({questionId: q.id}));
  const reserved = {...fixture[0], id: 'reserved-math-test', tags: ['exam-first']};
  const version = {...fixture[0], version: 2};
  const bank = [...fixture, reserved, version];
  const now = Date.now();
  d.exam = createExam(bank, attempts, {kind:'math-baseline'}, 'math-run', now, () => 0.64);
  assert.equal(d.exam.reused, 2);
  const planned = d.exam.plans[0].flat();
  assert.equal(new Set(planned.map((q) => q.id)).size, 44);
  assert.ok(!planned.some((q) => q.id === reserved.id || q.id === version.id && q.version !== 2));
  for (const [moduleIndex, batch] of d.exam.plans[0].entries()) {
    assert.equal(batch.length, 22);
    for (const [domain, first, second] of mathBaselineBlueprint)
      assert.equal(batch.filter((q) => q.domain === domain).length, [first, second][moduleIndex]);
  }
  startExam(d.exam, now + 1234);
  const first = d.exam.modules[0];
  assert.equal(first.deadline - first.started, 35 * 60000);
  assert.equal(first.started, now + 1234);
  finishModule(d, first.deadline);
  assert.equal(d.exam.phase, 'between');
  assert.equal(d.attempts.length, 0);
  continueExam(d.exam, first.deadline + 2000);
  const second = d.exam.modules[1];
  assert.equal(second.deadline - second.started, 35 * 60000);
  assert.deepEqual(second.questions, d.exam.plans[0][1]);
  const backup = {app:'sat-training-lab', version:1, state:d};
  assert.deepEqual(validateBackup(structuredClone(backup), data('taxonomy'), bank), d);
  finishModule(d, second.deadline);
  finishModule(d, second.deadline + 100);
  assert.equal(d.exam.phase, 'results');
  assert.equal(d.attempts.length, 44);
  assert.deepEqual(validateBackup(structuredClone(backup), data('taxonomy'), bank), d);
});
test('Math baseline gates missing domains even when bank has more than 44 questions', () => {
  const bank = fixture.filter((q) => q.id !== 'baseline-3-0' && q.id !== 'baseline-3-1');
  const last = mathBaselineReadiness(bank, []).at(-1);
  assert.equal(last.available, 6);
  assert.equal(last.required, 7);
  assert.throws(() => createExam(bank, [], {kind:'math-baseline'}, 'blocked', Date.now()), /by domain/);
});
