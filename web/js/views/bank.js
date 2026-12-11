import { el, box, btn, label, select, title, download } from '../core/ui.js';
import { smartSet } from '../core/smart.js';
import { request, summaries } from '../core/library.js';
import { questionEditor } from './question-editor.js';
import { day, key } from '../core/model.js';
export function view({ route, bank, params, state, start, save, taxonomy, all, go, toast, signal }) {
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
    readingCheck = el('a', { hidden: true }, 'Check my Reading and Writing domains'),
    count = el('input', { type: 'number', min: 1, value: diag ? 8 : 5 });
  const controls = {};
  const seen = new Set(state.attempts.map((a) => a.questionId));
  const incorrect = new Set(state.attempts.filter((a) => !a.isCorrect).map((a) => a.questionId));
  const marked = new Set(state.marks);
  const source = el(
    'select',
    {},
    el('option', { value: '' }, 'All sources'),
    el('option', { value: 'local' }, 'Built-in and individually added'),
  );
  const requestedSource = params.get('source');
  let sourceChanged = false;
  let manualCount = false;
  count.oninput = () => {
    manualCount = true;
  };
  let sourceRows = requestedSource ? [] : bank;
  source.onchange = async () => {
    sourceChanged = true;
    const selected = source.value;
    sourceRows = selected && selected !== 'local' ? [] : bank;
    page = 0;
    searchChanged();
    if (selected && selected !== 'local') {
      try {
        const rows = await summaries('', selected);
        if (!signal.aborted && selected === source.value) {
          sourceRows = rows;
          refresh();
        }
      } catch (e) {
        toast(e.message);
      }
    }
  };
  request('collections')
    .then((rows) => {
      if (signal.aborted) return;
      for (const c of rows.filter((c) => c.enabled))
        source.append(el('option', { value: c.id }, c.name));
      if (requestedSource && !sourceChanged) {
        if (requestedSource !== 'local' && !rows.some((c) => c.enabled && c.id === requestedSource)) {
          source.append(el('option', { value: requestedSource }, 'Unavailable collection'));
          source.value = requestedSource;
          toast('This collection is unavailable. Choose an enabled source.');
          return;
        }
        source.value = requestedSource;
        source.onchange();
      }
    })
    .catch((e) => toast(e.message));
  const options = {
    section: ['Reading and Writing', 'Math'],
    domain: [...new Set(bank.map((q) => q.domain))],
    skill: [...new Set(bank.map((q) => q.skill))],
    difficulty: ['easy', 'medium', 'hard'],
    review: ['draft', 'reviewed', 'published'],
    status: ['Unseen', 'Attempted', 'Incorrect', 'Bookmarked', 'Due'],
  };
  let pool = [];
  for (const [k, values] of Object.entries(options)) {
    controls[k] = select(['All', ...values], params.get(k) || 'All', refresh);
    filters.append(label(k[0].toUpperCase() + k.slice(1), controls[k]));
  }
  const search = el('input', {
    type: 'search',
    placeholder: 'Search questions',
    oninput: searchChanged,
  });
  const mode = select(
    ['practice', 'timed', 'smart'],
    ['smart', 'timed'].includes(params.get('mode')) ? params.get('mode') : 'practice',
  );
  mode.querySelector('[value=smart]').textContent = 'Smart Practice';
  const ratio = el('input', {
      type: 'number',
      min: 0,
      max: 100,
      required: true,
      value: state.settings.smart?.mathPercent ?? 50,
    }),
    cap = el('input', {
      type: 'number',
      min: 1,
      required: true,
      value: state.settings.smart?.dailyCap ?? 20,
    });
  const smart = box(
    'bar filters',
    label('Math share (%)', ratio),
    label('Daily Smart Practice limit', cap),
  );
  smart.hidden = mode.value !== 'smart';
  mode.onchange = () => (smart.hidden = mode.value !== 'smart');
  let page = 0,
    matchIds = new Set(),
    searchTicket = 0,
    debounce;
  function searchChanged() {
    page = 0;
    const ticket = ++searchTicket;
    const term = search.value.trim();
    matchIds = new Set();
    refresh();
    clearTimeout(debounce);
    if (term)
      debounce = setTimeout(async () => {
        try {
          const hits = await summaries(term, source.value);
          if (!signal.aborted && ticket === searchTicket) {
            matchIds = new Set(hits.map((q) => q.id));
            refresh();
          }
        } catch (e) {
          toast(e.message);
        }
      }, 180);
  }
  function refresh() {
    const status = controls.status.value;
    const readingSource =
      source.value &&
      source.value !== 'local' &&
      sourceRows.some((q) => q.section === 'Reading and Writing' && q.sources?.includes(source.value));
    readingCheck.hidden = diag || !readingSource;
    if (!readingCheck.hidden) {
      const params = new URLSearchParams({ source: source.value, section: 'Reading and Writing' });
      readingCheck.href = '#/diagnostic?' + params;
    }
    pool = sourceRows.filter((q) => {
      return (
        (!diag || !seen.has(q.id)) &&
        (!source.value || (source.value === 'local' ? !q.bulk : q.sources?.includes(source.value))) &&
        Object.keys(options)
          .filter((k) => k !== 'status')
          .every(
            (k) =>
              controls[k].value === 'All' ||
              (k === 'review' ? q.provenance.reviewStatus : q[k]) === controls[k].value,
          ) &&
        (status === 'All' ||
          (status === 'Unseen' && !seen.has(q.id)) ||
          (status === 'Attempted' && seen.has(q.id)) ||
          (status === 'Incorrect' && incorrect.has(q.id)) ||
          (status === 'Bookmarked' && marked.has(key(q))) ||
          (status === 'Due' && state.errors[key(q)]?.due <= day(Date.now()))) &&
        (matchIds.has(q.id) ||
          [q.skill, q.domain, q.stem, q.passage]
            .join(' ')
            .toLowerCase()
            .includes(search.value.trim().toLowerCase()))
      );
    });
    summary.textContent =
      pool.length +
      ' matching questions · ' +
      pool.filter((q) => q.provenance.reviewStatus === 'draft').length +
      ' awaiting independent review';
    count.max = Math.max(1, pool.length);
    if (!manualCount) count.value = Math.min(diag ? 8 : 5, Number(count.max));
    page = Math.min(page, Math.max(0, Math.ceil(pool.length / 40) - 1));
    list.replaceChildren(
      ...pool.slice(page * 40, (page + 1) * 40).map((q) =>
        box(
          'questionRow spread',
          box(
            '',
            el('strong', {}, q.skill),
            el(
              'div',
              { class: 'muted' },
              (q.originalId || q.id) +
                ' · ' +
                q.section +
                ' · ' +
                q.difficulty +
                ' · ' +
                q.provenance.reviewStatus +
                (seen.has(q.id) ? ' · seen' : ''),
            ),
          ),
          btn(marked.has(key(q)) ? 'Unbookmark' : 'Bookmark', () =>
            save((s) => {
              const id = key(q);
              s.marks = s.marks.includes(id) ? s.marks.filter((x) => x !== id) : [...s.marks, id];
            }),
          ),
        ),
      ),
    );
    if (pool.length > 40)
      list.append(
        box(
          'bar',
          page
            ? btn('Previous page', () => {
                page--;
                refresh();
              })
            : null,
          el('span', {}, 'Page ' + (page + 1) + ' of ' + Math.ceil(pool.length / 40)),
          (page + 1) * 40 < pool.length
            ? btn('Next page', () => {
                page++;
                refresh();
              })
            : null,
        ),
      );
  }
  function launch() {
    if (!count.reportValidity()) return;
    let selected = pool;
    if (!diag && mode.value === 'smart') {
      if (!ratio.reportValidity() || !cap.reportValidity()) return;
      selected = smartSet(
        pool,
        state.attempts,
        Number(count.value),
        Number(ratio.value),
        Number(cap.value),
      );
      if (!selected.length) {
        toast('Daily limit reached or no matching questions.');
        return;
      }
    } else if (diag) {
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
    start(
      selected.slice(0, Number(count.value)),
      diag ? 'diagnostic' : mode.value,
      {
        mathPercent: Number(ratio.value),
        dailyCap: Number(cap.value),
      },
      source.value,
    );
  }
  count.required = true;
  root.append(
    box(
      'card stack',
      label('Search', search),
      label('Source', source),
      el(
        'details',
        {
          class: 'filterPanel',
          open: Boolean(requestedSource) || [...params.keys()].some((k) => k in controls),
        },
        el('summary', {}, 'Filter questions'),
        filters,
      ),
      box(
        'bar filters',
        label('Set size', count),
        diag ? null : label('Mode', mode),
        btn(diag ? 'Begin diagnostic' : 'Start set', launch, true),
      ),
      smart,
      readingCheck,
      summary,
    ),
    list,
    el(
      'details',
      { class: 'importPanel' },
      el('summary', {}, 'Share locally authored questions'),
      btn('Download questions', () =>
        download('sat-question-pack.json', { schemaVersion: 1, questions: pool.filter((q) => !q.bulk) }),
      ),
    ),
  );
  if (!diag)
    root.insertBefore(questionEditor({ taxonomy, all, go, save, start, toast }), root.children[1]);
  refresh();
  return root;
}
