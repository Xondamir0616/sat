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
    'exam',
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
  if (c.smart !== undefined)
    check(
      obj(c.smart) &&
        Number.isSafeInteger(c.smart.mathPercent) &&
        c.smart.mathPercent >= 0 &&
        c.smart.mathPercent <= 100 &&
        Number.isSafeInteger(c.smart.dailyCap) &&
        c.smart.dailyCap >= 1,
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
    check(obj(q) && (versions.has(key(q)) || /^bulk-[a-f0-9]{64}$/.test(q.id)));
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
    if (a.reviewCause !== undefined)
      check(a.mode === 'exam' && !a.isCorrect && a.question?.section === 'Math' &&
        categories.includes(a.reviewCause) && a.reviewCause !== 'unknown' &&
        a.reviewCause !== 'grammar/vocabulary');
    if (a.mathBaseline != null) {
      const b = a.mathBaseline;
      check(obj(b) && a.mode === 'exam' && typeof b.id === 'string' &&
        [0, 1].includes(b.module) && a.sessionId === b.id + '-' + b.module &&
        finite(b.startedAt) && finite(b.moduleDurationMs) &&
        b.moduleDurationMs >= 0 && b.moduleDurationMs <= 2100000 &&
        [true, false, null].includes(b.previouslyAttempted));
    }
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
    s.marks.every((k) => versions.has(k) || /^bulk-[a-f0-9]{64}@[1-9]\d*$/.test(k)) &&
      s.scores.every((x) => obj(x) && date(x.date) && score(x.rw) && score(x.math)),
  );
  if (s.session !== null) {
    const t = s.session;
    check(
      obj(t) &&
        typeof t.id === 'string' &&
        ['practice', 'timed', 'diagnostic', 'review', 'smart'].includes(t.mode) &&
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
  if (s.exam != null) {
    const e = s.exam;
    check(
      obj(e) &&
        typeof e.id === 'string' &&
        ['module', 'full', 'rehearsal', 'math-baseline', 'fixed'].includes(e.kind) &&
        [0, 1].includes(e.section) &&
        ['running', 'between', 'break', 'results'].includes(e.phase),
    );
    check(
      list(e.modules) &&
        e.modules.length >= 1 &&
        e.modules.length <= (e.kind === 'math-baseline' ? 2 : 4) &&
        list(e.plans) &&
        e.plans.length === (['module', 'math-baseline'].includes(e.kind) ? 1 : 2),
    );
    e.plans.forEach((branches, section) => {
      check(list(branches) && branches.length === (e.kind === 'module' ? 1 : ['math-baseline', 'fixed'].includes(e.kind) ? 2 : 3));
      branches.forEach((qs) => {
        check(list(qs) && qs.length > 0 && qs.length <= 27);
        if (e.kind === 'math-baseline') check(qs.length === 22);
        if (e.kind === 'full' || e.kind === 'fixed') check(qs.length === [27, 22][section]);
        qs.forEach(snapshot);
      });
    });
    if (e.formNumber != null) check(Number.isSafeInteger(e.formNumber) && e.formNumber > 0);
    if (e.kind === 'fixed') {
      const modules = e.plans.flat();
      check(new Set(modules.flat().map(q => q.id)).size === 98);
      check(modules.every((qs, i) => qs.every(q =>
        q.section === (i < 2 ? 'Reading and Writing' : 'Math'))));
      check(e.section === (e.modules.length < 3 ? 0 : 1));
      check(e.modules.every((m, i) => m.questions?.length === modules[i].length &&
        m.questions.every((q, j) => key(q) === key(modules[i][j]))));
    }
    if (e.kind === 'math-baseline') {
      check(e.section === 1 && e.phase !== 'break');
      check(Number.isInteger(e.reused) && e.reused >= 0 && e.reused <= 44);
      const plannedIds = new Set(e.plans[0].flat().map((q) => q.id));
      check(plannedIds.size === 44);
      if (e.previouslyAttemptedIds != null)
        check(list(e.previouslyAttemptedIds) && e.previouslyAttemptedIds.length === e.reused &&
          new Set(e.previouslyAttemptedIds).size === e.reused &&
          e.previouslyAttemptedIds.every((id) => plannedIds.has(id)));
      check(e.modules.every((m, i) => m.questions?.length === 22 &&
        m.questions.every((q, n) => q.id === e.plans[0][i][n].id)));
    }
    e.modules.forEach((m) => {
      check(
        obj(m) &&
          list(m.questions) &&
          m.questions.length > 0 &&
          m.questions.length <= 27 &&
          m.mode === 'exam' &&
          typeof m.id === 'string' &&
          Number.isInteger(m.index) &&
          m.index >= 0 &&
          m.index < m.questions.length &&
          finite(m.started) &&
          finite(m.deadline),
      );
      m.questions.forEach(snapshot);
      for (const f of ['answers', 'flags', 'eliminated', 'elapsed', 'hints', 'submitted', 'confidence'])
        check(obj(m[f]));
      check(
        Object.values(m.answers).every((v) => typeof v === 'string') &&
          Object.values(m.eliminated).every(
            (v) => list(v) && v.every((id) => ['A', 'B', 'C', 'D'].includes(id)),
          ),
      );
    });
    if (e.phase === 'break') check(finite(e.breakUntil));
  }
  return s;
}
