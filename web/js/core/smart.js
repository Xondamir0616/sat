import { day } from './model.js';

export function smartSet(pool, attempts, size, mathPercent, dailyCap, now = Date.now()) {
  const today = day(now);
  const completed = attempts.filter((a) => a.mode === 'smart' && day(a.attemptedAt) === today).length;
  const n = Math.max(0, Math.min(pool.length, size, dailyCap - completed));
  const last = new Map(),
    skills = new Map();
  for (const a of attempts) {
    last.set(a.questionId, a);
    const totals = skills.get(a.question.skill) || [0, 0];
    totals[0] += Number(!a.isCorrect);
    totals[1]++;
    skills.set(a.question.skill, totals);
  }
  function priority(q) {
    const a = last.get(q.id),
      [missed, total] = skills.get(q.skill) || [0, 0];
    return (missed + 1) / (total + 2) + (!a ? 1.5 : !a.isCorrect ? 2 : 0);
  }
  const ranked = pool
    .map((q) => [q, priority(q)])
    .sort((a, b) => b[1] - a[1])
    .map((pair) => pair[0]);
  const math = ranked.filter((q) => q.section === 'Math'),
    reading = ranked.filter((q) => q.section !== 'Math');
  const m = Math.min(math.length, Math.max(n - reading.length, Math.round((n * mathPercent) / 100)));
  const out = [],
    rw = reading.slice(0, n - m),
    mq = math.slice(0, m);
  for (let i = 0; i < Math.max(rw.length, mq.length); i++) {
    if (rw[i]) out.push(rw[i]);
    if (mq[i]) out.push(mq[i]);
  }
  return out;
}
