import { baselineHistory } from '../core/baseline-history.js';
import { workedSolution } from './practice-feedback.js';
import { navIcon } from '../core/nav-icons.js';
import { images } from '../core/library.js';
import { el, box, btn, label, select, title } from '../core/ui.js';
import { day, stats, recommend, categories, key } from '../core/model.js';
const metric = (name, value, detail) =>
  box(
    'metric',
    el('small', {}, name),
    el('strong', {}, String(value)),
    el('span', { class: 'muted' }, detail),
  );
const sample = (s) => {
  return s.n ? s.correct + '/' + s.n + (s.n < 3 ? ' · small sample' : ' independent') : 'Not assessed';
};
export function view({ route, state, bank, taxonomy, go, start, save, toast }) {
  const now = Date.now(),
    today = day(now),
    settings = state.settings;
  const errors = Object.values(state.errors).sort((a, b) => a.due.localeCompare(b.due));
  const due = errors.filter((e) => e.due <= today),
    attempts = state.attempts;
  const [action, reason, path] = ['dashboard', 'planner'].includes(route)
    ? recommend(state, bank, now)
    : [];
  if (route === 'dashboard') {
    const score = state.scores.at(-1);
    const totals = new Map(),
      minutes = new Map();
    const seen = new Set();
    for (const a of attempts) {
      seen.add(a.questionId);
      const date = day(a.attemptedAt);
      minutes.set(date, (minutes.get(date) || 0) + a.durationMs / 60000);
      if (!a.isFirstExposure || a.hintsUsed) continue;
      const domain = a.question.domain;
      const row = totals.get(domain) || { n: 0, correct: 0 };
      row.n++;
      if (a.isCorrect) row.correct++;
      totals.set(domain, row);
    }
    const todayMinutes = Math.floor(minutes.get(today) || 0);
    const goal = settings.minutes;
    const ring = box('ring', navIcon('exam'));
    ring.style.setProperty('--complete', Math.min(100, (100 * todayMinutes) / goal) + '%');
    ring.setAttribute('aria-hidden', 'true');
    const week = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(now);
      date.setDate(date.getDate() - 6 + i);
      const active = minutes.has(day(date));
      return box(
        'dayMark',
        el('small', {}, date.toLocaleDateString('en', { weekday: 'short' }).slice(0, 2)),
        el(
          'span',
          { class: active ? 'done' : i === 6 ? 'today' : '', title: day(date) },
          active ? '✓' : date.getDate(),
        ),
      );
    });
    const session = state.session;
    const resume = session && !session.done;
    const firstSet = !attempts.length && !resume;
    const actionText = firstSet ? 'Ready to practice?' : action;
    const actionInfo = resume
      ? 'Question ' +
        (session.index + 1) +
        ' of ' +
        session.questions.length +
        ' · ' +
        session.questions[session.index].skill
      : firstSet
        ? 'Start with a short set of fresh questions.'
        : reason;
    let n = 0,
      correct = 0;
    for (const row of totals.values()) {
      n += row.n;
      correct += row.correct;
    }
    const stat = (icon, label, value, href, tone) =>
      el(
        'a',
        { class: 'quickStat ' + tone, href: '#/' + href },
        box('symbol', navIcon(icon)),
        box('', el('small', {}, label), el('strong', {}, value)),
      );
    const sectionCard = (section, icon, tone) => {
      const pool = bank.filter((q) => q.section === section);
      const qs = new URLSearchParams({ section });
      return box(
        'card subject ' + tone,
        el(
          'a',
          { class: 'subjectHead', href: '#/bank?' + qs },
          box('symbol', navIcon(icon)),
          box(
            '',
            el('h3', {}, section),
            el('small', {}, pool.length.toLocaleString('en') + ' questions'),
          ),
          navIcon('arrow'),
        ),
        [...new Set(pool.map((q) => q.domain))].map((domain) => {
          const row = totals.get(domain);
          return el(
            'a',
            { class: 'subjectRow', href: '#/bank?' + new URLSearchParams({ section, domain }) },
            el('span', {}, domain),
            el('small', {}, row ? row.correct + ' / ' + row.n : 'Not started'),
            navIcon('chevron'),
          );
        }),
      );
    };
    return box(
      'stack overview',
      box(
        'spread pageHeading',
        el('h1', {}, 'Study overview'),
        box(
          'bar',
          navIcon('planner'),
          new Date(now).toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' }),
        ),
      ),
      box(
        'daily',
        box(
          'hero',
          box('eyebrow bar', navIcon('spark'), 'Next session'),
          el('h2', {}, actionText),
          el('p', {}, actionInfo),
          box('bar launchActions',
            el(
              'button',
              { class: 'primary bar', onclick: () => go(path) },
              resume ? 'Continue session' : path === 'errors' ? 'Open Error Lab' : 'Choose questions',
              navIcon('arrow'),
            ),
            el('a', { class: 'btn bar', href: '#/exam' }, navIcon('exam'),
              state.exam && state.exam.phase !== 'results' ? 'Resume exam' : 'Practice exams'),
          ),
        ),
        box(
          'card goal',
          box(
            'spread',
            el('h2', {}, 'Daily goal'),
            el('a', { href: '#/planner', 'aria-label': 'Edit daily goal' }, navIcon('session')),
          ),
          box(
            'goalBody',
            ring,
            box(
              '',
              el('strong', {}, String(todayMinutes)),
              el('span', {}, ' / ' + goal + ' min'),
              el('small', {}, todayMinutes >= goal ? 'Goal reached' : 'Study time today'),
            ),
          ),
          box('days', week),
        ),
      ),
      box(
        'quickStats',
        stat('bank', 'Question bank', bank.length.toLocaleString('en'), 'bank', 'blue'),
        stat('solved', 'Attempted', seen.size.toLocaleString('en'), 'analytics', 'green'),
        stat(
          'diagnostic',
          'Accuracy',
          n ? Math.round((correct * 100) / n) + '%' : '—',
          'analytics',
          'violet',
        ),
        stat('errors', 'Due for review', due.length, 'errors', 'orange'),
      ),
      box(
        'spread sectionHeading',
        el('h2', {}, 'Practice by section'),
        el('a', { href: '#/analytics' }, 'View analytics', navIcon('arrow')),
      ),
      box(
        'grid subjects',
        sectionCard('Reading and Writing', 'book', 'blue'),
        sectionCard('Math', 'math', 'violet'),
      ),
      el(
        'a',
        { class: 'card journal spread', href: '#/analytics' },
        box('bar', navIcon('analytics'), el('strong', {}, 'Official score journal')),
        box(
          'bar',
          score ? score.date + ' · ' + (score.rw + score.math) + ' total' : 'Add a score',
          navIcon('arrow'),
        ),
      ),
    );
  }
  if (route === 'errors') {
    const root = box(
      'stack',
      title(
        'Error Lab',
        'Revisit skipped, incorrect, and assisted answers. Choose a cause after reading the explanation.',
      ),
    );
    if (!errors.length)
      return box(
        'stack',
        root,
        box(
          'card emptyReviews',
          navIcon('solved'),
          el('h2', {}, 'No reviews yet'),
          el('p', {}, 'Questions appear here after practice.'),
          btn('Choose questions', () => go('bank'), true),
        ),
      );
    if (due.length)
      root.append(
        btn(
          'Review due questions (' + Math.min(10, due.length) + ')',
          () =>
            start(
              due.slice(0, 10).map((e) => e.question),
              'review',
            ),
          true,
        ),
      );
    const histories = new Map(),
      fresh = new Map();
    const seen = new Set(attempts.map((a) => a.questionId));
    for (const a of attempts) {
      const id = key(a.question);
      if (!histories.has(id)) histories.set(id, []);
      histories.get(id).push(a);
    }
    for (const q of bank) if (!seen.has(q.id) && !fresh.has(q.skill)) fresh.set(q.skill, q);
    const pageSize = 10;
    let offset = 0;
    const more = btn('Show more reviews', appendReviews);
    function appendReviews() {
      more.remove();
      for (const e of errors.slice(offset, offset + pageSize)) {
        const q = e.question,
          history = histories.get(key(q)) || [];
        const note = el('textarea', { maxlength: 1500 }, e.note),
          cause = select(categories, e.category);
        const next = fresh.get(q.skill);
        root.append(
          box(
            'card stack',
            box('spread', el('small', {}, q.skill), el('span', { class: 'pill' }, 'Due ' + e.due)),
            el('h3', {}, q.stem),
            ...images(q),
            q.passage ? el('p', {}, q.passage) : null,
            workedSolution(q, settings.language),
            el(
              'details',
              {},
              el('summary', {}, 'Attempt history (' + history.length + ')'),
              history.map((a) =>
                el(
                  'p',
                  {},
                  day(a.attemptedAt) +
                    ' · ' +
                    (a.response || 'Skipped') +
                    ' · ' +
                    (a.isCorrect ? 'Correct' : 'Incorrect') +
                    (a.hintsUsed ? ' · assisted' : '') +
                    (a.confidence === 3 && !a.isCorrect ? ' · high confidence' : ''),
                ),
              ),
            ),
            label('Cause', cause),
            label('Your note', note),
            box(
              'bar',
              btn('Save note', async () => {
                await save((d) => {
                  const row = d.errors[q.id + '@' + q.version];
                  row.note = note.value;
                  row.category = cause.value;
                }, false);
                toast('Note saved.');
              }),
              btn('Practice again', () => start([q], 'review')),
              next
                ? btn('Try similar', () => start([next], 'practice'))
                : el('small', {}, 'No unseen question for this skill.'),
            ),
          ),
        );
      }
      offset += pageSize;
      if (offset < errors.length) root.append(more);
    }
    appendReviews();
    return root;
  }
  if (route === 'analytics') {
    const s = stats(attempts),
      date = el('input', { type: 'date', value: today, required: true });
    const score = () => el('input', { type: 'number', min: 200, max: 800, step: 10, required: true });
    const rw = score(),
      math = score();
    const log = el(
      'form',
      {
        class: 'bar filters',
        onsubmit: async (e) => {
          e.preventDefault();
          await save((d) =>
            d.scores.push({ date: date.value, rw: Number(rw.value), math: Number(math.value) }),
          );
        },
      },
      label('Test date', date),
      label('Reading and Writing', rw),
      label('Math', math),
      el('button', {}, 'Add result'),
    );
    const groupBy = select(['domain', 'skill', 'difficulty'], 'domain', draw),
      table = box('card breakdown');
    function draw() {
      const field = groupBy.value;
      const rows = new Map();
      for (const q of bank) {
        if (!rows.has(q[field])) rows.set(q[field], { n: 0, correct: 0 });
      }
      for (const a of attempts) {
        if (!a.isFirstExposure || a.hintsUsed) continue;
        const value = a.question[field];
        const row = rows.get(value) || { n: 0, correct: 0 };
        row.n++;
        if (a.isCorrect) row.correct++;
        rows.set(value, row);
      }
      table.replaceChildren(
        ...Array.from(rows, ([value, row]) =>
          box(
            'domain',
            el('a', { href: '#/bank?' + new URLSearchParams({ [field]: value }) }, value),
            row.n
              ? el('progress', {
                  class: 'setProgress',
                  value: row.correct,
                  max: row.n,
                  'aria-label': value + ' accuracy',
                })
              : box('track'),
            el('strong', {}, sample(row)),
          ),
        ),
      );
    }
    draw();
    const history = baselineHistory(attempts);
    const count = (r) => r.total ? r.correct + '/' + r.total + ' correct · ' + r.skipped + ' skipped' : '—';
    const elapsed = (ms) => {
      if (ms == null) return '—';
      const s = Math.round(ms / 1000);
      return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    };
    const comparison = box(
      'card stack',
      el('h2', {}, 'Math baseline history'),
      el('p', {}, 'Compare raw counts, not SAT scores. Forms can differ in difficulty and familiarity. The app cannot tell if you saw a question without recording an attempt.'),
      el('p', {}, 'Earlier runs saved without run details do not appear. Elapsed time counts both module clocks, not the gap between them.'),
      history.length ? el('div', { class: 'stack' }, ...history.map((r, index) =>
        el('details', index < 2 ? { open: '' } : {},
          el('summary', {}, new Date(r.startedAt).toLocaleString() + ' · ' + count(r.all) + ' · ' + elapsed(r.elapsedMs)),
          el('p', {}, 'No earlier recorded attempt: ' + count(r.fresh)),
          el('p', {}, 'Previously attempted: ' + count(r.repeated)),
          ...(r.unknown.total ? [el('p', {}, 'Prior practice unknown: ' + count(r.unknown))] : []),
        ))) : el('p', {}, 'No completed Math baseline runs with saved details yet.'),
    );
    return box(
      'stack',
      title(
        'Analytics',
        'Only first attempts without hints count toward independent accuracy. Fewer than three observations are labeled as a small sample.',
      ),
      box(
        'grid',
        metric(
          'Independent accuracy',
          s.n ? Math.round((100 * s.correct) / s.n) + '%' : '—',
          s.n + ' independent attempts',
        ),
        metric(
          'Median active time',
          s.median == null ? '—' : Math.round(s.median / 1000) + 's',
          'Answered independent questions',
        ),
        metric('Skipped', s.skips, 'All recorded attempts'),
      ),
      comparison,
      label('Group results by', groupBy),
      table,
      box(
        'card',
        el('h2', {}, 'Official score journal'),
        el('p', {}, 'Manually enter section scores from an official test.'),
        log,
        ...state.scores.map((x) =>
          el(
            'p',
            {},
            x.date +
              ' · Reading and Writing ' +
              x.rw +
              ' · Math ' +
              x.math +
              ' · Total ' +
              (x.rw + x.math),
          ),
        ),
      ),
    );
  }
  if (route === 'planner') {
    const minutes = el(
      'div',
      { class: 'segments', role: 'group', 'aria-label': 'Available minutes' },
      [10, 20, 30, 45, 60].map((n) =>
        el(
          'button',
          {
            'aria-pressed': String(settings.minutes === n),
            onclick: () =>
              save((d) => {
                d.settings.minutes = n;
              }),
          },
          n + ' min',
        ),
      ),
    );
    const rest = settings.rest === today,
      limit = Math.max(1, Math.floor(settings.minutes / 2));
    const byDay = new Map();
    for (const a of attempts) {
      const date = day(a.attemptedAt);
      byDay.set(date, (byDay.get(date) || 0) + 1);
    }
    const week = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(now);
      date.setDate(date.getDate() - 6 + i);
      const count = byDay.get(day(date)) || 0;
      return box(
        'studyDay',
        el('small', {}, date.toLocaleDateString('en', { weekday: 'narrow' })),
        el(
          'span',
          {
            class: count ? 'activeDay' : '',
            title: day(date) + ' · ' + count + ' attempts',
            'aria-label': day(date) + ' · ' + count + ' attempts',
          },
          String(count),
        ),
      );
    });
    return box(
      'stack',
      title(
        'Study planner',
        new Date(now).toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' }),
      ),
      box(
        'plannerGrid',
        box(
          'card plan stack',
          el('span', { class: 'eyebrow' }, 'Today’s session'),
          el('h2', {}, rest ? 'Rest day' : action),
          el('p', {}, rest ? 'Your next session will be here when you return.' : reason),
          rest ? null : minutes,
          rest
            ? null
            : btn(
                'Start a ' + settings.minutes + '-minute plan',
                () => {
                  if (state.session && !state.session.done) {
                    go('session');
                    return;
                  }
                  if (due.length) {
                    start(
                      due.slice(0, limit).map((e) => e.question),
                      'review',
                    );
                    return;
                  }
                  const skill = new URLSearchParams(path.split('?')[1]).get('skill');
                  const seen = new Set(attempts.map((a) => a.questionId));
                  const fresh = bank.filter((q) => !seen.has(q.id));
                  const pool = skill ? fresh.filter((q) => q.skill === skill) : fresh;
                  start((pool.length ? pool : bank).slice(0, limit), 'practice');
                },
                true,
              ),
          btn(rest ? 'Return to plan' : 'Take today off', () =>
            save((d) => (d.settings.rest = rest ? '' : today)),
          ),
        ),
        box(
          'card plannerWeek',
          el('h2', {}, 'Last 7 days'),
          el('p', {}, 'Questions attempted each day'),
          box('week', week),
          box(
            'domain',
            el('span', {}, 'Test date'),
            el(
              'strong',
              {},
              new Date(settings.target + 'T12:00:00').toLocaleDateString('en', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              }),
            ),
          ),
          box(
            'domain',
            el('span', {}, 'Due for review'),
            el('a', { href: '#/errors' }, String(due.length)),
          ),
          el(
            'a',
            {
              href: 'https://bluebook.collegeboard.org/students/practice',
              target: '_blank',
              rel: 'noreferrer',
            },
            'Official Bluebook practice tests ↗',
          ),
        ),
      ),
    );
  }
  throw Error('Unknown workspace page.');
}
