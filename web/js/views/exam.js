import { readingContent } from './reading.js';
import { images, hydrate } from '../core/library.js';
import { el, box, btn, title, label, select } from '../core/ui.js';
import {
  sections,
  sizes,
  createExam,
  startForm,
  mathBaselineReadiness,
  mathBaselineBlueprint,
  startExam,
  formPools,
  canRunFull,
  finishModule,
  continueExam,
  reserved,
} from '../core/exam.js';
import { mathTools } from '../core/math-tools.js';
import { buildForms, getForm, loadForm } from '../core/forms.js';
import { grade } from '../core/model.js';
import {
  markMathExamCause,
  mathReviewCauses,
  mathReviewTopics,
  unseenMathReviewSet,
} from '../core/math-exam-review.js';
import { workedSolution } from './practice-feedback.js';
import { satSources } from './sat-sources.js';

function fullscreen() {
  if (!document.fullscreenElement && document.documentElement.requestFullscreen)
    document.documentElement.requestFullscreen().catch(() => {});
}
function time(ms) {
  const n = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}
export function view({ state, all, bank, save, start, loadPracticeBank, go, signal, render }) {
  const exam = state.exam,
    current = exam?.modules.at(-1);
  const onClock = (callback) => {
    const t = setInterval(callback, 300);
    signal.addEventListener('abort', () => clearInterval(t), { once: true });
  };
  function study() {
    if (
      exam?.phase === 'running' &&
      !confirm('Return to Study mode? Your module timer will keep running.')
    )
      return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    go('dashboard');
  }
  function setup() {
    const section = select(sections, sections[0], refresh),
      length = el('select'),
      caption = el('p');
    function refresh() {
      const i = sections.indexOf(section.value);
      const available = bank.filter((q) => q.section === section.value && !reserved(q)).length;
      const counts = [...new Set([5, 10, Math.min(available, sizes[i])])].filter(
        (n) => n > 0 && n <= available,
      );
      length.replaceChildren(
        ...counts.map((n) =>
          el(
            'option',
            { value: n },
            (n === sizes[i] ? 'Standard module' : 'Short module') + ' · ' + n + ' questions',
          ),
        ),
      );
      caption.textContent =
        available +
        ' practice questions available. Unseen questions come first. The timer follows the pace of the selected section.';
    }
    refresh();
    const pools = formPools(all, state.attempts),
      ready = canRunFull(pools);
    const missing = pools.reduce(
      (sum, branches, i) => sum + branches.reduce((n, qs) => n + Math.max(0, sizes[i] - qs.length), 0),
      0,
    );
    async function begin(kind) {
      fullscreen();
      const plan = createExam(
        all,
        state.attempts,
        { kind, section: sections.indexOf(section.value), count: Number(length.value) },
        crypto.randomUUID(),
        Date.now(),
      );
      for (const branches of plan.plans)
        for (let i = 0; i < branches.length; i++) branches[i] = await hydrate(branches[i]);
      startExam(plan, Date.now());
      await save((d) => {
        if (d.exam && d.exam.phase !== 'results')
          throw Error('An exam is already running. Reload to resume.');
        if (['full', 'math-baseline'].includes(kind) && d.attempts.length !== state.attempts.length)
          throw Error('Exposure history changed. Reload to start.');
        d.exam = plan;
      });
    }
    const source = select(['Entire practice bank', 'Imported only'],
      state.imported.length || bank.some(q => q.bulk) ? 'Imported only' : 'Entire practice bank', rebuild);
    const types = ['Reading and Writing · 27 / 32 min', 'Math · 22 / 35 min', 'Full practice · 98 / 134 min'];
    const format = select(types, types[0], showNumbers);
    const number = el('select', { onchange: preview });
    const info = el('p', { 'aria-live': 'polite' });
    const launch = btn('Start selected form', async () => {
      const index = Number(number.value);
      const type = format.selectedIndex === 2 ? 'complete' : format.selectedIndex;
      launch.disabled = source.disabled = format.disabled = number.disabled = true;
      info.textContent = 'Loading selected questions…';
      try {
        fullscreen();
        const plans = await loadForm(catalog, type, index, hydrate);
        if (signal.aborted) return;
        await save(d => {
          if (d.exam && d.exam.phase !== 'results') throw Error('Another exam is active. Reload to resume.');
          d.exam = startForm(plans, type, index + 1, crypto.randomUUID(), Date.now());
        });
      } catch (error) {
        info.textContent = error.message;
        launch.disabled = source.disabled = format.disabled = number.disabled = false;
      }
    }, true);
    let catalog;
    function rebuild() {
      catalog = buildForms(all, state.imported, source.selectedIndex === 1);
      format.selectedIndex = catalog[0].modules.length || !catalog[1].modules.length ? 0 : 1;
      showNumbers();
    }
    function showNumbers() {
      const t = format.selectedIndex;
      const count = t === 2 ? Math.floor(Math.min(...catalog.map(c => c.modules.length)) / 2)
        : catalog[t].modules.length;
      number.replaceChildren(...Array.from({length: count}, (_, i) =>
        el('option', {value: i}, 'Form ' + (i + 1))));
      number.disabled = launch.disabled = !count;
      preview();
    }
    function preview() {
      const type = format.selectedIndex;
      const counts = catalog.map((c,i) => (i ? 'Math' : 'R&W') + ' ' + c.available).join(' · ');
      if (number.disabled) {
        const missing = catalog.map((c,i) => [i, sizes[i] * (type === 2 ? 2 : 1) - c.available])
          .filter(([i,n]) => n > 0 && (type === 2 || type === i))
          .map(([i,n]) => n + ' ' + sections[i]).join(' and ');
        info.textContent = counts + '. Need ' + missing + ' more distinct questions.';
        return;
      }
      const qs = getForm(catalog, type === 2 ? 'complete' : type, Number(number.value)).flat(2);
      const seen = new Set(state.attempts.map(a => a.questionId));
      info.textContent = counts + ' · ' + number.length + ' forms available. ' +
        qs.filter(q => seen.has(q.id)).length + ' of ' + qs.length + ' previously attempted. ' +
        (type === 2 ? 'Fixed modules 27 + 27, 10-minute break, 22 + 22. ' : '') +
        (qs.some(q => q.provenance.reviewStatus === 'draft') ? 'Includes unreviewed questions.' : '');
    }
    rebuild();
    const forms = box('card stack formPicker',
      el('h2', {}, 'Numbered practice forms'),
      box('bar filters', label('Question source', source), label('Format', format), label('Form number', number)),
      info,
      box('bar', launch, el('a', {href: '#/imports'}, 'Import Center')),
    );
    const full = btn('Start full exam', () => begin('full'));
    full.disabled = !ready;
    const coverage = mathBaselineReadiness(all, state.attempts);
    const baseline = btn('Start Math baseline', () => begin('math-baseline'), true);
    baseline.disabled = coverage.some((r) => r.available < r.required);
    return box(
      'stack',
      title('Exam mode', 'Choose a section and work through it under exam conditions.'),
      forms,
      box(
        'card stack',
        el('h2', {}, 'Math section baseline'),
        el('p', {}, 'Two mixed modules: 22 questions and 35 minutes each. All four Math domains, no repeats within the section. This local practice is not adaptive and does not give a 200–800 score.'),
        el('p', {}, baseline.disabled
          ? 'Import more Math questions to meet the coverage below. For now, use a shorter timed module.'
          : 'Unseen questions come first; previously seen questions are used only where needed.'),
        el('ul', {}, ...coverage.map((r) => el('li', {}, r.domain + ': ' + r.available + ' available · ' + r.required + ' needed · ' + r.unseen + ' unseen'))),
        baseline,
      ),
      satSources(state.settings.language),
      box(
        'examGrid',
        box(
          'card plan stack',
          el('span', { class: 'eyebrow' }, 'Module practice'),
          el('h2', {}, 'Start a timed module'),
          label('Exam section', section),
          label('Module length', length),
          caption,
          btn('Start module', () => begin('module'), true),
        ),
        box(
          'card stack',
          el('h2', {}, 'Full adaptive practice'),
          el(
            'p',
            {},
            'Reading and Writing: 2 × 32 minutes. Math: 2 × 35 minutes. A 10-minute break separates the sections.',
          ),
          el(
            'p',
            {},
            ready
              ? 'Both sections and their branching modules are ready.'
              : missing + ' more unseen, reviewed questions needed in the dedicated exam pools.',
          ),
          full,
          btn('Open timed practice', () => go('bank?mode=timed')),
        ),
      ),
      box(
        'card spread',
        box(
          '',
          el('h2', {}, 'Four-module rehearsal'),
          el(
            'p',
            {},
            'Try the whole sequence with 5 questions per module, a section break and a second module selected from your first result. Uses the practice bank.',
          ),
        ),
        btn('Start short rehearsal', () => begin('rehearsal')),
      ),
    );
  }
  if (!exam) return setup();
  if (exam.phase === 'results') {
    const items = exam.modules.flatMap((m) =>
      m.questions.map((q, i) => ({ q, response: m.answers[i] || '', flag: m.flags[i], attemptId: m.id + '/' + i })),
    );
    const summary = (rows) => rows.filter((x) => grade(x.q, x.response)).length + '/' + rows.length;
    const baseline = exam.kind === 'math-baseline';
    const topics = mathReviewTopics(items);
    const attempts = new Map(state.attempts.map((a) => [a.id, a]));
    const reviewStatus = el('p', { role: 'status', 'aria-live': 'polite' });
    const practice = btn('Practice up to 3 unseen questions', async () => {
      practice.disabled = true;
      reviewStatus.textContent = 'Checking your bank for unseen questions…';
      try {
        const available = await loadPracticeBank();
        if (signal.aborted) return;
        const questions = unseenMathReviewSet(topics, available.bank, available.attempts);
        if (!questions.length) {
          reviewStatus.textContent = 'No unseen questions match these skills. Import more Math questions or review the items below.';
          return;
        }
        reviewStatus.textContent = questions.length < 3
          ? 'Only ' + questions.length + ' unseen matching question' + (questions.length === 1 ? ' is' : 's are') + ' available.'
          : 'Three unseen matching questions are ready.';
        await start(questions, 'practice');
      } catch (e) {
        reviewStatus.textContent = 'Could not start the practice set. ' + e.message;
      } finally {
        practice.disabled = false;
      }
    }, true);
    function causeFor(q, response, attemptId, index) {
      const attempt = attempts.get(attemptId);
      if (q.section !== 'Math' || grade(q, response) || !attempt) return null;
      const caption = el('p', { 'aria-live': 'polite' });
      const control = select(mathReviewCauses, attempt.reviewCause || 'unknown', async (cause) => {
        try {
          await save((d) => markMathExamCause(d, attemptId, cause), false);
          caption.textContent = cause === 'unknown' ? 'Cause cleared.' : 'Cause saved.';
        } catch {
          caption.textContent = 'Could not save this cause. Try again.';
        }
      });
      control.options[0].textContent = 'Not classified';
      return box('stack', label('Cause for question ' + (index + 1), control), caption);
    }
    return box(
      'stack',
      title(
        exam.formNumber ? 'Exam results · Form ' + exam.formNumber : 'Exam results',
        items.filter((x) => grade(x.q, x.response)).length +
          ' correct across ' +
          items.length +
          ' questions.',
      ),
      ...(baseline ? [box(
        'card stack',
        el('h2', {}, 'Math baseline breakdown'),
        el('p', {}, 'Raw accuracy across all 44 questions, not an official SAT score. Previously seen questions in this run: ' + exam.reused + '.'),
        el('ul', {},
          ...exam.modules.map((m, i) => el('li', {}, 'Module ' + (i + 1) + ': ' + summary(m.questions.map((q, n) => ({ q, response: m.answers[n] || '' }))))),
          ...mathBaselineBlueprint.map(([domain]) =>
            el('li', {}, domain + ': ' + summary(items.filter((v) => v.q.domain === domain)))),
        ),
      )] : []),
      box(
        'bar',
        btn(
          'Choose another module',
          () =>
            save((d) => {
              if (d.exam?.id === exam.id && d.exam.phase === 'results') d.exam = null;
            }),
          true,
        ),
        btn('Study mode', study),
      ),
      ...(topics.length ? [box(
        'card stack',
        el('h2', {}, 'What to practice next'),
        el('p', {}, topics[0].missed >= 2
          ? 'These skills had repeated misses in this run. Skipped and incorrect questions count as misses.'
          : 'No skill had repeated misses in this run. Here is one missed skill you can practice.'),
        el('ul', {}, ...topics.map((topic) =>
          el('li', {}, topic.skill + ': ' + topic.missed + ' missed of ' + topic.total))),
        el('p', {}, 'Open a missed question below to record your own cause and review the solution.'),
        practice,
        reviewStatus,
      )] : []),
      ...items.map(({ q, response, flag, attemptId }, i) =>
        el(
          'details',
          { class: 'card' },
          el(
            'summary',
            {},
            i +
              1 +
              '. ' +
              q.skill +
              ' · ' +
              (!response ? 'Skipped' : grade(q, response) ? 'Correct' : 'Incorrect') +
              (flag ? ' · marked' : ''),
          ),
          el('p', {}, q.passage),
          el('h3', {}, q.stem),
          ...images(q),
          ...(q.options || []).map((o) => el('p', {}, o.id + '. ' + o.text)),
          el(
            'p',
            {},
            'Your answer: ' +
              (response || '—') +
              ' · Key: ' +
              (q.correctOptionId || q.acceptedResponses.join(', ')),
          ),
          causeFor(q, response, attemptId, i),
          workedSolution(q, state.settings.language),
        ),
      ),
    );
  }
  if (exam.phase !== 'running') {
    const wait = exam.phase === 'break',
      countdown = el('strong');
    const next = btn(
      'Begin next module',
      () => {
        fullscreen();
        save((d) => {
          if (d.exam?.id === exam.id && d.exam.phase === exam.phase) continueExam(d.exam, Date.now());
        });
      },
      true,
    );
    const tick = () => {
      next.disabled = wait && exam.kind !== 'rehearsal' && Date.now() < exam.breakUntil;
      countdown.textContent = wait ? time(exam.breakUntil - Date.now()) : '';
    };
    tick();
    onClock(tick);
    return box(
      'card plan stack',
      title(wait ? 'Section break' : 'Module complete', 'Your submitted answers are locked.'),
      countdown,
      next,
      btn('Study mode', study),
    );
  }
  const i = current.index,
    q = current.questions[i],
    n = current.questions.length;
  let expiring = false;
  async function edit(fn, refresh = true) {
    await save((d) => {
      const live = d.exam?.modules.at(-1);
      if (d.exam?.phase !== 'running' || live.id !== current.id || live.index !== i) return;
      if (Date.now() >= live.deadline) {
        finishModule(d, Date.now());
        return;
      }
      fn(live, d);
    }, refresh);
  }
  const clock = el('strong', { class: 'examClock', 'aria-label': 'Time remaining' });
  const tick = () => {
    clock.textContent = current.hideClock ? 'Hidden' : time(current.deadline - Date.now());
    if (Date.now() >= current.deadline && !expiring) {
      expiring = true;
      render();
    }
  };
  tick();
  onClock(tick);
  const nav = el('dialog', { class: 'examNav' }),
    openNav = btn('Question ' + (i + 1) + ' of ' + n, () => nav.showModal());
  const answered = current.questions.filter((_, j) => current.answers[j]?.trim()).length;
  const progress = el('progress', {
    class: 'examProgress',
    max: n,
    value: answered,
    'aria-label': 'Questions answered',
  });
  const status = el(
    'p',
    {},
    n -
      answered +
      ' unanswered · ' +
      Object.values(current.flags).filter(Boolean).length +
      ' marked for review',
  );
  const grid = box(
    'numberGrid',
    current.questions.map((_, j) =>
      el(
        'button',
        {
          class: (current.answers[j]?.trim() ? 'answered ' : '') + (current.flags[j] ? 'flagged' : ''),
          'aria-current': i === j ? 'step' : null,
          'aria-label':
            'Question ' +
            (j + 1) +
            (current.flags[j] ? ', marked' : '') +
            (current.answers[j]?.trim() ? ', answered' : ', unanswered'),
          onclick: () => edit((m) => (m.index = j)),
        },
        String(j + 1) + (current.flags[j] ? ' ⚑' : ''),
      ),
    ),
  );
  const finish = btn(
    'Submit module',
    () => {
      if (confirm('Submit this module and lock all answers?'))
        edit((m, d) => finishModule(d, Date.now()));
    },
    true,
  );
  nav.append(
    el('h2', {}, 'Review module'),
    status,
    grid,
    box(
      'bar',
      btn('Keep working', () => nav.close()),
      finish,
    ),
  );
  function answer(v) {
    const pending = JSON.stringify({ moduleId: current.id, index: i, value: v, at: Date.now() });
    try {
      sessionStorage.setItem('sat-exam-answer', pending);
    } catch {}
    edit((m) => (m.answers[i] = v), false).then(() => {
      try {
        if (sessionStorage.getItem('sat-exam-answer') === pending)
          sessionStorage.removeItem('sat-exam-answer');
      } catch {}
    });
    const count = current.questions.filter((_, j) => (j === i ? v : current.answers[j])?.trim()).length;
    progress.value = count;
    status.textContent =
      n -
      count +
      ' unanswered · ' +
      Object.values(current.flags).filter(Boolean).length +
      ' marked for review';
    grid.children[i].classList.toggle('answered', !!v.trim());
    grid.children[i].setAttribute(
      'aria-label',
      'Question ' +
        (i + 1) +
        (current.flags[i] ? ', marked' : '') +
        (v.trim() ? ', answered' : ', unanswered'),
    );
  }
  const options = box('stack');
  if (q.type === 'spr')
    options.append(
      label(
        'Your numeric answer',
        el('input', {
          type: 'text',
          value: current.answers[i] || '',
          maxlength: 24,
          oninput: (e) => answer(e.target.value),
        }),
      ),
    );
  else
    for (const o of q.options) {
      const ruled = current.eliminated[i]?.includes(o.id);
      options.append(
        box(
          'choiceRow',
          el(
            'label',
            { class: 'choice' + (ruled ? ' ruled' : '') },
            el('input', {
              type: 'radio',
              name: 'exam-answer',
              checked: current.answers[i] === o.id,
              onchange: () => answer(o.id),
            }),
            el('b', {}, o.id),
            o.text,
          ),
          el(
            'button',
            {
              'aria-label': (ruled ? 'Restore ' : 'Eliminate ') + o.id,
              'aria-pressed': String(!!ruled),
              onclick: () =>
                edit((m) => {
                  const ids = m.eliminated[i] || [];
                  m.eliminated[i] = ids.includes(o.id)
                    ? ids.filter((id) => id !== o.id)
                    : [...ids, o.id];
                }),
            },
            ruled ? 'Undo' : 'Strike',
          ),
        ),
      );
    }
  const mark = el(
    'button',
    {
      'aria-pressed': String(!!current.flags[i]),
      onclick: () => edit((m) => (m.flags[i] = !m.flags[i])),
    },
    current.flags[i] ? '⚑ Marked' : '⚐ Mark for review',
  );
  const content = readingContent(q);
  const passage = content.passage.length
    ? box('examPassage', el('span', { class: 'eyebrow' }, 'Reading passage'), ...content.passage)
    : null;
  return box(
    'examRoom',
    box(
      'examTop',
      box('', el('small', {}, 'SAT Training Lab · Exam'), el('h1', {}, sections[exam.section])),
      box(
        'clockGroup',
        clock,
        btn(current.hideClock ? 'Show timer' : 'Hide timer', () =>
          edit((m) => (m.hideClock = !m.hideClock)),
        ),
      ),
      box('bar', btn('Full screen', fullscreen), btn('Study mode', study)),
    ),
    progress,
    box(
      'examBody' + (passage ? ' hasPassage' : ''),
      passage,
      box(
        'examQuestion',
        box(
          'spread',
          el('span', { class: 'eyebrow' }, 'Module ' + exam.modules.length + ' · Question ' + (i + 1)),
          mark,
        ),
        el('h2', {}, content.stem),
        ...content.artwork,
        options,
        q.section === 'Math' ? mathTools(false) : null,
      ),
    ),
    box(
      'examFoot',
      openNav,
      box(
        'bar',
        i ? btn('Back', () => edit((m) => m.index--)) : null,
        i < n - 1
          ? btn('Next', () => edit((m) => m.index++), true)
          : btn('Review module', () => nav.showModal(), true),
      ),
    ),
    nav,
  );
}
