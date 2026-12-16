import { reserved } from './exam.js';
import { categories, currentBank, grade, key } from './model.js';

export const mathReviewCauses = categories.filter((cause) => cause !== 'grammar/vocabulary');

function skillId(q) {
  return q.domain + '\u0000' + q.skill;
}

export function mathReviewTopics(items) {
  const totals = new Map();
  for (const { q, response } of items) {
    if (q.section !== 'Math' || !q.domain || !q.skill) continue;
    const id = skillId(q);
    if (!totals.has(id)) totals.set(id, { id, domain: q.domain, skill: q.skill, total: 0, missed: 0 });
    const row = totals.get(id);
    row.total++;
    if (!grade(q, response || '')) row.missed++;
  }
  const ranked = [...totals.values()]
    .filter((row) => row.missed)
    .sort((a, b) => b.missed - a.missed || b.missed / b.total - a.missed / a.total || a.skill.localeCompare(b.skill));
  const repeated = ranked.filter((row) => row.missed >= 2);
  return repeated.length ? repeated.slice(0, 2) : ranked.slice(0, 1);
}

export function unseenMathReviewSet(topics, bank, attempts, limit = 3) {
  const seen = new Set(attempts.map((a) => a.questionId));
  const pools = topics.map(() => []);
  const bySkill = new Map(topics.map((topic, i) => [topic.id, pools[i]]));
  for (const q of currentBank(bank)) {
    if (q.section !== 'Math' || seen.has(q.id) || reserved(q)) continue;
    bySkill.get(skillId(q))?.push(q);
  }
  const selected = [];
  for (let i = 0; i < limit && selected.length < limit; i++) {
    for (const pool of pools) {
      if (pool[i] && selected.length < limit) selected.push(pool[i]);
    }
  }
  return selected;
}

export function markMathExamCause(state, attemptId, cause) {
  if (!mathReviewCauses.includes(cause)) return false;
  const index = state.attempts.findIndex((a) => a.id === attemptId);
  const attempt = state.attempts[index];
  if (!attempt || attempt.mode !== 'exam' || attempt.isCorrect || attempt.question.section !== 'Math')
    return false;
  const updated = { ...attempt };
  if (cause === 'unknown') delete updated.reviewCause;
  else updated.reviewCause = cause;
  state.attempts[index] = updated;
  const row = state.errors[key(attempt.question)];
  if (row?.last === attemptId) state.errors[key(attempt.question)] = { ...row, category: cause };
  return true;
}
