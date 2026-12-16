import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { markMathExamCause, mathReviewTopics, unseenMathReviewSet } from '../../web/js/core/math-exam-review.js';
import { key } from '../../web/js/core/model.js';

const builtin = JSON.parse(readFileSync(new URL('../../web/data/questions.json', import.meta.url))).questions;
const math = builtin.filter((q) => q.section === 'Math');
const a = math[0], b = math.find((q) => q.skill !== a.skill), c = math.find((q) => q.skill !== a.skill && q.skill !== b.skill);
const question = (q, id, change = {}) => ({...q, id, ...change});
const miss = (q) => ({q, response: ''});
const correct = (q) => ({q, response: q.correctOptionId || q.acceptedResponses[0]});

test('at most two repeatedly missed skills with counts, not inferred causes', () => {
  const rows = [miss(a), miss(question(a, 'also-a')), correct(question(a, 'correct-a')),
    miss(b), miss(question(b, 'also-b')), miss(c), correct(c), miss(builtin.find((q) => q.section !== 'Math'))];
  const topics = mathReviewTopics(rows);
  assert.deepEqual(topics.map(({ skill, missed, total }) => ({skill, missed, total})), [
    {skill: b.skill, missed: 2, total: 2},
    {skill: a.skill, missed: 2, total: 3},
  ]);
  assert.deepEqual(mathReviewTopics([miss(a)]).map((t) => t.missed), [1]);
  assert.deepEqual(mathReviewTopics([correct(a)]), []);
});

test('unseen recommendations round robin, never fill gaps from another skill or a reserved pool', () => {
  const topics = mathReviewTopics([miss(a), miss(a), miss(b), miss(b)]);
  const one = question(a, 'candidate-a1'), newer = question(a, one.id, {version: one.version + 1});
  const two = question(a, 'candidate-a2'), three = question(b, 'candidate-b1');
  const reserved = question(a, 'reserved', {tags: ['exam-first']});
  const wrongSkill = question(c, 'unrelated');
  const bank = [one, newer, two, three, wrongSkill, reserved];
  const selected = unseenMathReviewSet(topics, bank, []);
  assert.equal(selected.length, 3);
  assert.equal(new Set(selected.slice(0, 2).map((q) => q.skill)).size, 2);
  assert.ok(selected.includes(newer));
  assert.deepEqual(unseenMathReviewSet(topics, bank, [one, two].map((q) => ({questionId: q.id}))), [three]);
  assert.deepEqual(unseenMathReviewSet(topics, bank, [one, two, three].map((q) => ({questionId: q.id}))), []);
});

test('cause is opt-in per attempt and only its own current Error Lab row changes', () => {
  const attempt = {id:'exam-0/0', mode:'exam', isCorrect:false, question:a};
  const row = {last:attempt.id, category:'pacing', note:'already written'};
  const state = {attempts:[attempt], errors:{[key(a)]:row}};
  assert.equal(attempt.reviewCause, undefined);
  assert.equal(markMathExamCause(state, attempt.id, 'inferred'), false);
  assert.equal(markMathExamCause(state, attempt.id, 'calculation'), true);
  assert.notEqual(state.attempts[0], attempt);
  assert.equal(state.attempts[0].reviewCause, 'calculation');
  assert.deepEqual(state.errors[key(a)], {...row, category:'calculation'});
  state.errors[key(a)] = {...row, last:'a newer attempt'};
  markMathExamCause(state, attempt.id, 'unknown');
  assert.equal(state.attempts[0].reviewCause, undefined);
  assert.equal(state.errors[key(a)].category, 'pacing');
});
