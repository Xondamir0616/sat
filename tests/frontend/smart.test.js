import test from 'node:test';
import assert from 'node:assert/strict';
import { smartSet } from '../../web/js/core/smart.js';
test('Smart Practice respects the daily cap, available section mix and new/missed items', () => {
  const pool = Array.from({ length: 10 }, (_, i) => ({
    id: String(i),
    section: i < 5 ? 'Math' : 'Reading and Writing',
    skill: i % 2 ? 'odd' : 'even',
  }));
  const now = Date.now(),
    attempts = [
      { questionId: '3', question: pool[3], isCorrect: false, mode: 'smart', attemptedAt: now },
    ];
  const chosen = smartSet(pool, attempts, 10, 50, 5, now);
  assert.equal(chosen.length, 4);
  assert.equal(chosen.filter((q) => q.section === 'Math').length, 2);
  assert.ok(chosen.includes(pool[3]));
  assert.deepEqual(smartSet(pool, attempts, 10, 50, 1, now), []);
  assert.equal(smartSet(pool.slice(0, 3), [], 7, 0, 10, now).length, 3);
});
