import { grade, makeSession, record, currentBank } from './model.js';

export const sections = ['Reading and Writing', 'Math'];
export const sizes = [27, 22];
const minutes = [32, 35];
const labels = ['first', 'standard', 'challenge'];
export const reserved = (q) =>
  Array.isArray(q.tags) &&
  q.tags.some((t) => labels.includes(t.replace(/^exam-/, '')) && t.startsWith('exam-'));

export const mathBaselineBlueprint = [
  ['Algebra', 8, 7],
  ['Advanced Math', 7, 8],
  ['Problem-Solving and Data Analysis', 4, 3],
  ['Geometry and Trigonometry', 3, 4],
];

export function mathBaselineReadiness(bank, attempts) {
  const seen = new Set(attempts.map((a) => a.questionId));
  const pool = currentBank(bank).filter((q) => q.section === 'Math' && !reserved(q));
  return mathBaselineBlueprint.map(([domain, first, second]) => {
    const questions = pool.filter((q) => q.domain === domain);
    return {
      domain,
      required: first + second,
      available: questions.length,
      unseen: questions.filter((q) => !seen.has(q.id)).length,
    };
  });
}

export function formPools(bank, attempts) {
  bank = currentBank(bank);
  const seen = new Set(attempts.map((a) => a.questionId));
  return sections.map((section) =>
    labels.map((label) =>
      bank.filter(
        (q) =>
          q.section === section &&
          !seen.has(q.id) &&
          q.provenance.reviewStatus !== 'draft' &&
          q.tags?.includes('exam-' + label) &&
          q.tags.filter((t) => ['exam-first', 'exam-standard', 'exam-challenge'].includes(t)).length ===
            1,
      ),
    ),
  );
}
export function canRunFull(pools) {
  return pools.every((branches, section) => branches.every((items) => items.length >= sizes[section]));
}
function shuffled(items, random) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
export function createExam(bank, attempts, { kind, section, count }, id, now, random = Math.random) {
  bank = currentBank(bank);
  let plans, reused = 0;
  const previouslyAttemptedIds = [];
  if (kind === 'full') {
    const pools = formPools(bank, attempts);
    if (!canRunFull(pools)) throw Error('The reviewed exam pools are incomplete.');
    plans = pools.map((branches, s) =>
      branches.map((items) => shuffled(items, random).slice(0, sizes[s])),
    );
  } else if (kind === 'math-baseline') {
    const requirements = mathBaselineReadiness(bank, attempts);
    if (requirements.some((r) => r.available < r.required))
      throw Error('Not enough distinct Math questions by domain for two mixed modules.');
    const seen = new Set(attempts.map((a) => a.questionId));
    const pool = bank.filter((q) => q.section === 'Math' && !reserved(q));
    const modules = [[], []];
    for (const [domain, first, second] of mathBaselineBlueprint) {
      const candidates = shuffled(pool.filter((q) => q.domain === domain), random)
        .sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id)))
        .slice(0, first + second);
      candidates.forEach((q, i) => {
        const paired = 2 * Math.min(first, second);
        modules[i < paired ? i % 2 : first > second ? 0 : 1].push(q);
        if (seen.has(q.id)) {
          reused++;
          previouslyAttemptedIds.push(q.id);
        }
      });
    }
    const rating = { easy: 1, medium: 2, hard: 3 };
    plans = [modules.map((items) =>
      shuffled(items, random).sort((a, b) => rating[a.difficulty] - rating[b.difficulty]),
    )];
  } else if (kind === 'rehearsal') {
    const seen = new Set(attempts.map((a) => a.questionId));
    plans = sections.map((sectionName) => {
      const pool = shuffled(
        bank.filter((q) => q.section === sectionName && !reserved(q)),
        random,
      ).sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id)));
      if (pool.length < 15) throw Error('The short rehearsal needs 15 distinct questions per section.');
      const first = pool.splice(0, 5);
      const rating = { easy: 1, medium: 2, hard: 3 };
      const rest = pool.slice(0, 10).sort((a, b) => rating[a.difficulty] - rating[b.difficulty]);
      return [first, rest.slice(0, 5), rest.slice(5, 10)];
    });
  } else {
    const seen = new Set(attempts.map((a) => a.questionId));
    const pool = shuffled(
      bank.filter((q) => q.section === sections[section] && !reserved(q)),
      random,
    ).sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id)));
    if (!Number.isInteger(count) || count < 1 || count > sizes[section] || pool.length < count)
      throw Error('Insufficient questions for this module.');
    plans = [[pool.slice(0, count)]];
  }
  const exam = {
    id,
    kind,
    section: kind === 'math-baseline' ? 1 : kind === 'module' ? section : 0,
    plans,
    modules: [],
    phase: 'running',
    breakUntil: null,
    ...(kind === 'math-baseline' ? { reused, previouslyAttemptedIds } : {}),
  };
  startExam(exam, now);
  return exam;
}
export function startExam(exam, now) {
  exam.modules = [];
  beginModule(exam, exam.plans[0][0], now);
}

export function startForm(plans, section, number, id, now) {
  const complete = plans.length === 2;
  const exam = {
    id, kind: complete ? 'fixed' : 'module', section: complete ? 0 : section,
    formNumber: number, plans, modules: [], phase: 'running', breakUntil: null,
  };
  startExam(exam, now);
  return exam;
}

function beginModule(exam, questions, now) {
  const module = makeSession(questions, 'exam', exam.id + '-' + exam.modules.length, now);
  module.flags = {};
  module.eliminated = {};
  module.deadline =
    now + Math.round((minutes[exam.section] * 60000 * questions.length) / sizes[exam.section]);
  exam.modules.push(module);
  exam.phase = 'running';
}
export function finishModule(state, now) {
  const exam = state.exam;
  if (exam?.phase !== 'running') return;
  const module = exam.modules.at(-1);
  module.done = true;
  module.finished = Math.min(now, module.deadline);
  const moduleCount = exam.kind === 'math-baseline' ? 2 : exam.kind === 'module' ? 1 : 4;
  if (exam.modules.length < moduleCount) {
    if (exam.modules.length === 2) {
      exam.phase = 'break';
      exam.breakUntil = module.finished + 600000;
    } else exam.phase = 'between';
    return;
  }
  exam.phase = 'results';
  const previouslyAttempted = Array.isArray(exam.previouslyAttemptedIds) ?
    new Set(exam.previouslyAttemptedIds) : null;
  exam.modules.forEach((m, module) => m.questions.forEach((q, i) =>
    record(state, m, i, m.finished, exam.kind === 'math-baseline' ? {
      id: exam.id,
      startedAt: exam.modules[0].started,
      module,
      moduleDurationMs: Math.max(0, m.finished - m.started),
      previouslyAttempted: previouslyAttempted ? previouslyAttempted.has(q.id) : null,
    } : undefined)));
}
export function continueExam(exam, now) {
  if (exam.phase === 'break') {
    if (exam.kind !== 'rehearsal' && now < exam.breakUntil) return;
    exam.section = 1;
    beginModule(exam, exam.plans[1][0], now);
  } else if (exam.phase === 'between') {
    if (exam.kind === 'fixed') {
      beginModule(exam, exam.plans[exam.section][1], now);
      return;
    }
    if (exam.kind === 'math-baseline') {
      beginModule(exam, exam.plans[0][1], now);
      return;
    }
    const first = exam.modules.at(-1);
    const correct = first.questions.filter((q, i) => grade(q, first.answers[i] || '')).length;
    const branch = correct / first.questions.length >= 0.65 ? 2 : 1;
    beginModule(exam, exam.plans[exam.section][branch], now);
  }
}
