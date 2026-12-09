import { el, box, btn, label, select, title, download } from '../core/ui.js';
import { questionEditor } from './question-editor.js';
import { day, key } from '../core/model.js';
export function view({ route, bank, params, state, start, save, taxonomy, all, go, toast }) {
  const diag = route === 'diagnostic';
  const root = box(
    'stack',
    title(
      diag ? 'Diagnostic' : 'Question bank',
      diag
        ? 'Sample unseen questions across domains. Feedback appears after the set.'
        : 'Choose a skill, build a set, and check each answer locally.',
    ),
  );
  const filters = box('bar filters'),
    list = box('stack'),
    summary = el('p'),
    count = el('input', { type: 'number', min: 1, max: 100, value: diag ? 8 : 5 });
  const controls = {};
  const seen = new Set(state.attempts.map((a) => a.questionId));
  const options = {
    section: ['Reading and Writing', 'Math'],
    domain: [...new Set(bank.map((q) => q.domain))],
    skill: [...new Set(bank.map((q) => q.skill))],
    difficulty: ['easy', 'medium', 'hard'],
    status: ['Unseen', 'Attempted', 'Incorrect', 'Bookmarked', 'Due'],
  };
  let pool = [];
  for (const [k, values] of Object.entries(options)) {
    controls[k] = select(['All', ...values], params.get(k) || 'All', refresh);
    filters.append(label(k[0].toUpperCase() + k.slice(1), controls[k]));
  }
  const search = el('input', { type: 'search', placeholder: 'Search questions', oninput: refresh });
  const mode = select(['practice', 'timed'], params.get('mode') === 'timed' ? 'timed' : 'practice');
  let visibleCount = 40;
  function refresh() {
    const status = controls.status.value;
    pool = bank.filter((q) => {
      const a = state.attempts.filter((x) => x.questionId === q.id);
      return (
        (!diag || !seen.has(q.id)) &&
        Object.keys(options)
          .filter((k) => k !== 'status')
          .every((k) => controls[k].value === 'All' || q[k] === controls[k].value) &&
        (status === 'All' ||
          (status === 'Unseen' && !a.length) ||
          (status === 'Attempted' && a.length) ||
          (status === 'Incorrect' && a.some((x) => !x.isCorrect)) ||
          (status === 'Bookmarked' && state.marks.includes(key(q))) ||
          (status === 'Due' && state.errors[key(q)]?.due <= day(Date.now()))) &&
        [q.skill, q.domain, q.stem, q.passage]
          .join(' ')
          .toLowerCase()
          .includes(search.value.toLowerCase())
      );
    });
    summary.textContent =
      pool.length +
      ' matching questions · ' +
      pool.filter((q) => q.provenance.reviewStatus === 'draft').length +
      ' awaiting independent review';
    list.replaceChildren(
      ...pool.slice(0, visibleCount).map((q) =>
        box(
          'questionRow spread',
          box(
            '',
            el('strong', {}, q.skill),
            el(
              'div',
              { class: 'muted' },
              q.id +
                ' · ' +
                q.section +
                ' · ' +
                q.difficulty +
                ' · ' +
                q.provenance.reviewStatus +
                (seen.has(q.id) ? ' · seen' : ''),
            ),
          ),
          btn(state.marks.includes(key(q)) ? 'Unbookmark' : 'Bookmark', () =>
            save((s) => {
              const id = key(q);
              s.marks = s.marks.includes(id) ? s.marks.filter((x) => x !== id) : [...s.marks, id];
            }),
          ),
        ),
      ),
    );
    if (pool.length > visibleCount)
      list.append(
        btn('Show more questions', () => {
          visibleCount += 40;
          refresh();
        }),
      );
  }
  function launch() {
    if (!count.reportValidity()) return;
    let selected = pool;
    if (diag) {
      const buckets = Object.groupBy
        ? Object.groupBy(pool, (q) => q.domain)
        : pool.reduce((g, q) => {
            (g[q.domain] ??= []).push(q);
            return g;
          }, {});
      selected = [];
      for (let i = 0; i < pool.length; i++)
        for (const bucket of Object.values(buckets)) if (bucket[i]) selected.push(bucket[i]);
    } else selected = [...pool].sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id)));
    start(selected.slice(0, Number(count.value)), diag ? 'diagnostic' : mode.value);
  }
  count.required = true;
  root.append(
    box(
      'card stack',
      label('Search', search),
      el(
        'details',
        { class: 'filterPanel', open: [...params.keys()].some((k) => k in controls) },
        el('summary', {}, 'Filter questions'),
        filters,
      ),
      box(
        'bar filters',
        label('Set size', count),
        diag ? null : label('Mode', mode),
        btn(diag ? 'Begin diagnostic' : 'Start set', launch, true),
      ),
      summary,
    ),
    list,
    el(
      'details',
      { class: 'importPanel' },
      el('summary', {}, 'Share this selection'),
      btn('Download questions', () =>
        download('sat-question-pack.json', { schemaVersion: 1, questions: pool }),
      ),
    ),
  );
  if (!diag)
    root.insertBefore(questionEditor({ taxonomy, all, go, save, start, toast }), root.children[1]);
  refresh();
  return root;
}
