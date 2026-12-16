import assert from 'node:assert/strict';
import { test } from 'node:test';
import { baselineHistory } from '../../web/js/core/baseline-history.js';

const fixture = (id, startedAt) => Array.from({ length: 44 }, (_, i) => {
  const module = i < 22 ? 0 : 1;
  return {
    mode: 'exam', sessionId: id + '-' + module, questionId: 'q' + i,
    response: i ? '1' : '', isCorrect: i !== 0, durationMs: i ? 500 : 3000,
    mathBaseline: { id, startedAt, module, moduleDurationMs: 60000,
      previouslyAttempted: i === 43 ? null : i % 2 === 0 },
  };
});
test('lists distinct complete baseline runs and separates recorded practice from unknown', () => {
  const first = fixture('first', 1), second = fixture('second', 2);
  const history = baselineHistory([
    ...first, ...second, ...fixture('partial', 3).slice(1),
    ...first.map(({ mathBaseline, ...row }) => row),
  ]);
  assert.deepEqual(history.map((r) => r.id), ['second', 'first']);
  assert.deepEqual(history[0].all, { total: 44, correct: 43, skipped: 1, medianMs: 500, timed: 43 });
  assert.deepEqual([history[0].fresh.total, history[0].repeated.total, history[0].unknown.total], [21, 22, 1]);
  assert.equal(history[0].elapsedMs, 120000);
});
