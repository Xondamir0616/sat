import { images } from '../core/library.js';
import { el, box, btn, label, select, title, diagram } from '../core/ui.js';
import { day, stats, recommend, categories } from '../core/model.js';
const metric = (name, value, detail) =>
  box(
    'metric',
    el('small', {}, name),
    el('strong', {}, String(value)),
    el('span', { class: 'muted' }, detail),
  );
const sample = (rows) => {
  const s = stats(rows);
  return s.n ? s.correct + '/' + s.n + (s.n < 3 ? ' · small sample' : ' independent') : 'Not assessed';
};
export function view({ route, state, bank, taxonomy, go, start, save, toast }) {
  const now = Date.now(),
    today = day(now),
    settings = state.settings;
  const errors = Object.values(state.errors).sort((a, b) => a.due.localeCompare(b.due));
  const due = errors.filter((e) => e.due <= today),
    attempts = state.attempts;
  const [action, reason, path] = recommend(state, bank, now);
  const domainPanel = (section) => {
    const qs = bank.filter((q) => q.section === section);
    return box(
      'card',
      el('span', { class: 'eyebrow' }, qs.length + ' questions'),
      el('h2', {}, section),
      [...new Set(qs.map((q) => q.domain))].map((d) =>
        box(
          'domain',
          el('span', {}, d),
          el('small', {}, sample(attempts.filter((a) => a.question.domain === d))),
        ),
      ),
    );
  };
  if (route === 'dashboard') {
    const score = state.scores.at(-1);
    return box(
      'stack',
      title('Study overview', 'Your practice, review schedule, and domain progress.'),
      box(
        'hero',
        el('span', { class: 'eyebrow' }, 'Your next session'),
        el('h2', {}, action),
        el('p', {}, reason),
        btn(
          (path === 'session'
            ? 'Continue session'
            : path === 'errors'
              ? 'Open Error Lab'
              : 'Choose questions') + '  →',
          () => go(path),
        ),
        diagram(),
      ),
      box(
        'statStrip',
        metric('Practice bank', bank.length, 'Original and imported questions'),
        metric('Due for review', due.length, 'Ready to revisit today'),
        metric(
          'Target date',
          new Date(settings.target + 'T12:00:00').toLocaleDateString('en', {
            month: 'short',
            day: 'numeric',
          }),
          settings.target.slice(0, 4) + ' test target',
        ),
      ),
      box(
        'section spread',
        el('h2', {}, 'Domain progress'),
        btn('View analytics', () => go('analytics')),
      ),
      box('grid', domainPanel('Reading and Writing'), domainPanel('Math')),
      box(
        'card',
        el('h3', {}, 'Official score journal'),
        score
          ? el('p', {}, score.date + ' · ' + (score.rw + score.math) + ' total')
          : el('p', {}, 'Add a Bluebook result to track official practice scores.'),
        btn('Open journal', () => go('analytics')),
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
          'card',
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
    for (const e of errors) {
      const q = e.question,
        history = attempts.filter((a) => a.questionId === q.id && a.questionVersion === q.version);
      const note = el('textarea', { maxlength: 1500 }, e.note),
        cause = select(categories, e.category);
      const next = bank.find((x) => x.skill === q.skill && !attempts.some((a) => a.questionId === x.id));
      root.append(
        box(
          'card stack',
          box('spread', el('small', {}, q.skill), el('span', { class: 'pill' }, 'Due ' + e.due)),
          el('h3', {}, q.stem),
          ...images(q),
          q.passage ? el('p', {}, q.passage) : null,
          el(
            'p',
            {},
            q.explanation[settings.language] || q.explanation.en || 'The source has no explanation.',
          ),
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
              });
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
      table = box('card');
    function draw() {
      table.replaceChildren(
        ...[...new Set(bank.map((q) => q[groupBy.value]))].map((value) =>
          box(
            'domain',
            value,
            el('strong', {}, sample(attempts.filter((a) => a.question[groupBy.value] === value))),
          ),
        ),
      );
    }
    draw();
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
    const week = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(now);
      date.setDate(date.getDate() - 6 + i);
      const count = attempts.filter((a) => day(a.attemptedAt) === day(date)).length;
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
                  const fresh = bank.filter((q) => !attempts.some((a) => a.questionId === q.id));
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
