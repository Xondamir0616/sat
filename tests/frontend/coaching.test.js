import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hintsFor, responseFeedback } from '../../web/js/core/coaching.js';

test('every SAT skill has a method for imported questions without hints', () => {
  const data = (name) =>
    JSON.parse(readFileSync(new URL('../../web/data/' + name + '.json', import.meta.url)));
  const lessons = data('lessons');
  for (const skill of Object.values(data('taxonomy')).flat()) {
    assert.equal(hintsFor({ skill }, lessons)[0], lessons[skill][0]);
    assert.ok(lessons[skill][0].length > 10);
  }
  assert.deepEqual(hintsFor({ hints: ['Use the diagram.'] }, {}), ['Use the diagram.']);
});

test('feedback distinguishes verifiable numeric differences and selected distractors', () => {
  const q = { type: 'spr', acceptedResponses: ['1/4', '.2500'] };
  assert.match(responseFeedback(q, '-0.25'), /opposite sign/);
  assert.match(responseFeedback(q, '4'), /reciprocal/);
  assert.match(responseFeedback(q, '25'), /factor of 100/);
  assert.match(responseFeedback(q, '0.0025'), /factor of 100/);
  assert.match(responseFeedback(q, 'x'), /entry format/);
  assert.match(responseFeedback(q, ''), /Before reading/);
  assert.match(responseFeedback(q, '6'), /intermediate/);
  assert.equal(responseFeedback(q, '.25'), '');
  assert.equal(
    responseFeedback(
      { type: 'mcq', correctOptionId: 'B', distractorExplanations: { A: 'Check the units.' } },
      'A',
    ),
    'Check the units.',
  );
});

test('choice-specific coaching reads the selected explanation, including grouped choices', () => {
  const q = {
    type: 'mcq',
    correctOptionId: 'B',
    explanation: {
      en: 'Choice B is correct. Choice A is incorrect and may result from a calcu lation error. Choices C and D are incorrect because they reverse the slope.',
    },
  };
  assert.match(responseFeedback(q, 'A'), /Recalculate/);
  assert.match(responseFeedback(q, 'C'), /slope/);
  assert.match(responseFeedback(q, 'D', 'ru'), /наклон/);
  assert.equal(responseFeedback(q, 'B'), '');
});
