export const categories = [
  'unknown',
  'concept gap',
  'interpretation',
  'calculation',
  'grammar/vocabulary',
  'careless',
  'pacing',
];
export const initial = () => ({
  schemaVersion: 1,
  settings: { target: '2027-03-06', minutes: 20, language: 'en', sound: false },
  imported: [],
  attempts: [],
  errors: {},
  marks: [],
  session: null,
  exam: null,
  scores: [],
});
export const key = (q) => q.id + '@' + q.version;
export const day = (time) => {
  const d = new Date(time);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
};
export function rational(input) {
  const s = String(input).trim();
  if (s.length > 24 || !/^-?(?:\d+\/\d+|\d+(?:\.\d*)?|\.\d+)$/.test(s)) return null;
  if (s.includes('/')) {
    const [a, b] = s.split('/').map(BigInt);
    return b === 0n ? null : [a, b];
  }
  const places = s.split('.')[1]?.length || 0;
  return [BigInt(s.replace('.', '')), 10n ** BigInt(places)];
}
export function grade(q, response) {
  if (q.type === 'mcq') return response === q.correctOptionId;
  const r = rational(response);
  return (
    !!r &&
    q.acceptedResponses.some((x) => {
      const a = rational(x);
      return a && a[0] * r[1] === r[0] * a[1];
    })
  );
}
const text = (s) => typeof s === 'string' && s.trim().length > 0 && s.length <= 6000;
export function validatePack(pack, taxonomy, existing = []) {
  const fail = (m) => {
    throw Error(m);
  };
  if (
    pack?.schemaVersion !== 1 ||
    !Array.isArray(pack.questions) ||
    !pack.questions.length ||
    pack.questions.length > 1000
  )
    fail('Expected a version 1 pack of 1–1000 questions.');
  const ids = new Set(existing.map(key));
  for (const q of pack.questions) {
    if (
      !q ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(q.id) ||
      typeof q.id !== 'string' ||
      !Number.isSafeInteger(q.version) ||
      q.version < 1 ||
      ids.has(key(q))
    )
      fail('Invalid or duplicate question version.');
    ids.add(key(q));
    const domains = Object.keys(taxonomy);
    if (
      !Object.hasOwn(taxonomy, q.domain) ||
      !taxonomy[q.domain].includes(q.skill) ||
      q.section !== (domains.indexOf(q.domain) < 4 ? 'Reading and Writing' : 'Math')
    )
      fail('Unknown section, domain or skill.');
    if (
      !['easy', 'medium', 'hard'].includes(q.difficulty) ||
      !text(q.stem) ||
      typeof q.passage !== 'string' ||
      q.passage.length > 12000 ||
      !q.explanation ||
      typeof q.explanation !== 'object' ||
      Array.isArray(q.explanation) ||
      !Object.values(q.explanation).every((v) => typeof v === 'string') ||
      !Array.isArray(q.hints) ||
      !q.hints.every(text)
    )
      fail('Invalid question text, hints or explanation.');
    if (
      !['draft', 'reviewed', 'published'].includes(q.provenance?.reviewStatus) ||
      !text(q.provenance.author) ||
      !text(q.provenance.license) ||
      !text(q.provenance.kind)
    )
      fail('Invalid provenance.');
    if (q.tags !== undefined && (!Array.isArray(q.tags) || !q.tags.every(text)))
      fail('Invalid question tags.');
    if (
      !Array.isArray(q.assets) ||
      !q.assets.every((a) => /^[a-f0-9]{64}$/.test(a?.image) && text(a.alt))
    )
      fail('Invalid local image reference.');
    if (q.type === 'mcq') {
      if (
        !Array.isArray(q.options) ||
        q.options.length !== 4 ||
        !q.options.every((o, i) => o.id === 'ABCD'[i] && text(o.text)) ||
        new Set(q.options.map((o) => o.text)).size !== 4 ||
        !q.options.some((o) => o.id === q.correctOptionId)
      )
        fail('Invalid choices, rationale or answer key.');
    } else if (
      q.type !== 'spr' ||
      q.section !== 'Math' ||
      !Array.isArray(q.acceptedResponses) ||
      !q.acceptedResponses.length ||
      !q.acceptedResponses.every((x) => typeof x === 'string' && rational(x))
    )
      fail('Invalid numeric answer key.');
  }
  return pack.questions;
}
export function currentBank(all) {
  const versions = new Map();
  for (const q of all)
    if (!versions.has(q.id) || versions.get(q.id).version < q.version) versions.set(q.id, q);
  return [...versions.values()];
}
export function makeSession(questions, mode, id, now) {
  return {
    id,
    mode,
    index: 0,
    questions,
    answers: {},
    hints: {},
    confidence: {},
    elapsed: {},
    submitted: {},
    started: now,
    done: false,
  };
}
export function record(state, s, index, now, mathBaseline) {
  if (s.submitted[index]) return;
  const q = s.questions[index],
    response = (s.answers[index] || '').trim();
  const a = {
    id: s.id + '/' + index,
    questionId: q.id,
    questionVersion: q.version,
    question: q,
    sessionId: s.id,
    mode: s.mode,
    response,
    isCorrect: grade(q, response),
    attemptedAt: now,
    durationMs: s.elapsed[index] || 0,
    hintsUsed: s.hints[index] || 0,
    confidence: s.confidence[index] || null,
    isFirstExposure: !state.attempts.some((x) => x.questionId === q.id),
    sourcePack: q.provenance.author,
    ...(mathBaseline ? { mathBaseline } : {}),
  };
  state.attempts.push(a);
  s.submitted[index] = true;
  const k = key(q),
    previous = state.errors[k];
  if (!a.isCorrect || a.hintsUsed || previous) {
    const stage =
      a.isCorrect && !a.hintsUsed
        ? Math.min(3, (previous?.stage ?? -1) + 1)
        : Math.max(0, (previous?.stage ?? 0) - 1);
    const due = new Date(now);
    due.setDate(due.getDate() + [1, 3, 7, 14][stage]);
    state.errors[k] = {
      question: q,
      stage,
      due: day(due),
      category: previous?.category || 'unknown',
      note: previous?.note || '',
      last: a.id,
    };
  }
}
export function stats(attempts) {
  const independent = attempts.filter((a) => a.isFirstExposure && !a.hintsUsed);
  const times = independent
    .filter((a) => a.response && a.durationMs > 0)
    .map((a) => a.durationMs)
    .sort((a, b) => a - b);
  const middle = Math.floor(times.length / 2);
  return {
    n: independent.length,
    correct: independent.filter((a) => a.isCorrect).length,
    median: times.length ? (times[middle] + times[Math.floor((times.length - 1) / 2)]) / 2 : null,
    skips: attempts.filter((a) => !a.response).length,
  };
}
export function recommend(state, bank, now) {
  if (state.session && !state.session.done)
    return ['Resume session', 'Your last set is still in progress.', 'session'];
  const due = Object.values(state.errors).filter((x) => x.due <= day(now));
  if (due.length)
    return ['Review due questions', due.length + ' questions are ready for spaced review.', 'errors'];
  const seen = new Set(state.attempts.map((a) => a.questionId));
  const unseen = bank.filter((q) => !seen.has(q.id));
  if (!unseen.length)
    return ['Revisit your work', 'You have attempted every question in this bank.', 'bank'];
  const skills = new Set(unseen.map((q) => q.skill));
  const missed = state.attempts.findLast((a) => !a.isCorrect && skills.has(a.question.skill));
  return missed
    ? [
        'Practice a skill',
        'A fresh question is available in ' + missed.question.skill + '.',
        'bank?skill=' + encodeURIComponent(missed.question.skill),
      ]
    : ['Start practice', 'Build your baseline with questions you haven’t tried.', 'bank?status=Unseen'];
}
