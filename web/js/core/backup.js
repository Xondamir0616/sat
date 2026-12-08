import { validatePack, key, categories } from './model.js';
const obj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const list = Array.isArray;
const finite = (x) => Number.isFinite(x) && x >= 0;
const date = (x) =>
  typeof x === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(x) &&
  !Number.isNaN(Date.parse(x + 'T12:00:00Z')) &&
  new Date(x + 'T12:00:00Z').toISOString().slice(0, 10) === x;
const score = (x) => Number.isInteger(x) && x >= 200 && x <= 800 && x % 10 === 0;
export function validateBackup(data, taxonomy, base) {
  function check(condition) {
    if (!condition) throw Error('Invalid or incompatible SAT progress backup.');
  }
  check(data?.app === 'sat-training-lab' && data.version === 1 && data.state?.schemaVersion === 1);
  const s = data.state,
    c = s.settings;
  const allowed = new Set([
    'schemaVersion',
    'settings',
    'imported',
    'attempts',
    'errors',
    'marks',
    'session',
    'scores',
  ]);
  check(Object.keys(s).every((k) => allowed.has(k)));
  check(
    obj(c) &&
      date(c.target) &&
      [10, 20, 30, 45, 60].includes(c.minutes) &&
      ['en', 'ru'].includes(c.language) &&
      typeof c.sound === 'boolean',
  );
  check(list(s.imported) && list(s.attempts) && obj(s.errors) && list(s.scores) && list(s.marks));
  const accepted = [...base];
  for (let i = 0; i < s.imported.length; i += 1000) {
    const batch = s.imported.slice(i, i + 1000);
    validatePack({ schemaVersion: 1, questions: batch }, taxonomy, accepted);
    accepted.push(...batch);
  }
  const versions = new Map([...base, ...s.imported].map((q) => [key(q), q]));
  function snapshot(q) {
    check(obj(q) && versions.has(key(q)));
    // Snapshots also carry their own validated text and key.
    validatePack({ schemaVersion: 1, questions: [q] }, taxonomy);
  }
  const ids = new Set();
  for (const a of s.attempts) {
    check(
      obj(a) &&
        typeof a.id === 'string' &&
        !ids.has(a.id) &&
        typeof a.sessionId === 'string' &&
        typeof a.response === 'string' &&
        typeof a.isCorrect === 'boolean' &&
        typeof a.isFirstExposure === 'boolean' &&
        finite(a.attemptedAt) &&
        finite(a.durationMs) &&
        finite(a.hintsUsed),
    );
    snapshot(a.question);
    check(a.question.id === a.questionId && a.question.version === a.questionVersion);
    ids.add(a.id);
  }
  for (const [id, e] of Object.entries(s.errors)) {
    check(
      obj(e) &&
        date(e.due) &&
        categories.includes(e.category) &&
        typeof e.note === 'string' &&
        Number.isInteger(e.stage) &&
        e.stage >= 0 &&
        e.stage <= 3 &&
        ids.has(e.last),
    );
    snapshot(e.question);
    check(id === key(e.question));
  }
  check(
    s.marks.every((k) => versions.has(k)) &&
      s.scores.every((x) => obj(x) && date(x.date) && score(x.rw) && score(x.math)),
  );
  if (s.session !== null) {
    const t = s.session;
    check(
      obj(t) &&
        typeof t.id === 'string' &&
        ['practice', 'timed', 'diagnostic', 'review'].includes(t.mode) &&
        list(t.questions) &&
        Number.isInteger(t.index) &&
        t.index >= 0 &&
        t.index < t.questions.length &&
        typeof t.done === 'boolean' &&
        finite(t.started),
    );
    t.questions.forEach(snapshot);
    for (const field of ['answers', 'submitted', 'hints', 'elapsed', 'confidence']) {
      check(obj(t[field]));
      for (const [index, v] of Object.entries(t[field])) {
        check(/^\d+$/.test(index) && Number(index) < t.questions.length);
        if (field === 'answers') check(typeof v === 'string');
        if (field === 'elapsed' || field === 'hints') check(finite(v));
        if (field === 'confidence') check(v === null || [1, 2, 3].includes(v));
        if (field === 'submitted') check(v === true && ids.has(t.id + '/' + index));
      }
    }
    if (t.mode === 'timed') check(finite(t.deadline));
    if (t.done) check(t.questions.every((_, i) => t.submitted[i]));
  }
  return s;
}
