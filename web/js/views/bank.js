import { navIcon } from '../core/nav-icons.js';
import { el, box, btn, label, select, title, download } from '../core/ui.js';
import { readingDiagnostic } from '../core/reading-diagnostic.js';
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
    list = box('questionList'),
    summary = el('p', { class: 'matchSummary', 'aria-live': 'polite' }),
    readingCheck = btn('Check my Reading and Writing domains', launchReading),
    readingCaption = el('small'),
    readingLink = el('a', { hidden: true }, 'Check my Reading and Writing domains'),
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
    status: diag ? ['Unseen', 'Bookmarked'] : ['Unseen', 'Attempted', 'Incorrect', 'Bookmarked', 'Due'],
  };
  let pool = [];
  for (const [k, values] of Object.entries(options)) {
    controls[k] = select(
      ['All', ...values],
      values.includes(params.get(k)) ? params.get(k) : 'All',
      () => {
        page = 0;
        refresh();
      },
    );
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
  const pageSize = 20;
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
    if (term && source.value !== 'local')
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
  signal.addEventListener('abort', () => clearTimeout(debounce));
  function bookmark(q) {
    const id = key(q);
    const active = marked.has(id);
    const button = btn(navIcon('bookmark'), async () => {
      button.disabled = true;
      try {
        let saved;
        await save((s) => {
          saved = !s.marks.includes(id);
          s.marks = saved ? [...s.marks, id] : s.marks.filter((x) => x !== id);
        }, false);
        if (signal.aborted) return;
        if (saved) marked.add(id);
        else marked.delete(id);
        refresh();
      } finally {
        button.disabled = false;
      }
    });
    button.title = active ? 'Unbookmark' : 'Bookmark';
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-pressed', String(active));
    return button;
  }
  function refresh() {
    const term = search.value.trim().toLowerCase();
    const today = day(Date.now());
    const active = Object.keys(options)
      .filter((k) => k !== 'status' && controls[k].value !== 'All')
      .map((k) => [k, controls[k].value]);

    const status = controls.status.value;
    readingLink.hidden = diag || !source.value || source.value === 'local' ||
      !sourceRows.some((q) => q.section === 'Reading and Writing' && q.sources?.includes(source.value));
    if (!readingLink.hidden)
      readingLink.href = '#/diagnostic?' + new URLSearchParams({ source: source.value, section: 'Reading and Writing' });
    const { selected, reused } = selectedReading();
    readingCheck.disabled = !selected.length;
    readingCaption.textContent = selected.length
      ? selected.length + ' questions · ' + reused + ' previously seen · results by domain, not an SAT score.'
      : 'No eligible Reading and Writing questions from this source.';
    pool = sourceRows.filter((q) => {
      return (
        (!diag || !seen.has(q.id)) &&
        (!source.value || (source.value === 'local' ? !q.bulk : q.sources?.includes(source.value))) &&
        active.every(
          ([field, value]) => (field === 'review' ? q.provenance.reviewStatus : q[field]) === value,
        ) &&
        (status === 'All' ||
          (status === 'Unseen' && !seen.has(q.id)) ||
          (status === 'Attempted' && seen.has(q.id)) ||
          (status === 'Incorrect' && incorrect.has(q.id)) ||
          (status === 'Bookmarked' && marked.has(key(q))) ||
          (status === 'Due' && state.errors[key(q)]?.due <= today)) &&
        (!term ||
          matchIds.has(q.id) ||
          [q.originalId || q.id, q.skill, q.domain, q.stem, q.passage]
            .join(' ')
            .toLowerCase()
            .includes(term))
      );
    });
    begin.disabled = !pool.length;
    summary.textContent =
      pool.length +
      ' matching questions · ' +
      pool.filter((q) => q.provenance.reviewStatus === 'draft').length +
      ' awaiting independent review';
    count.max = Math.max(1, pool.length);
    if (!manualCount) count.value = Math.min(diag ? 8 : 5, Number(count.max));
    page = Math.min(page, Math.max(0, Math.ceil(pool.length / pageSize) - 1));
    list.replaceChildren(
      ...pool
        .slice(page * pageSize, (page + 1) * pageSize)
        .map((q) =>
          box(
            'questionRow bankRow',
            box('badgeIcon', navIcon(q.section === 'Math' ? 'math' : 'book')),
            box(
              'questionName',
              el('strong', {}, q.skill),
              el(
                'small',
                {},
                [
                  q.originalId || q.id,
                  q.section,
                  q.provenance.reviewStatus,
                  seen.has(q.id) ? 'seen' : '',
                ]
                  .filter(Boolean)
                  .join(' · '),
              ),
            ),
            el('span', { class: 'difficulty ' + q.difficulty }, q.difficulty),
            bookmark(q),
          ),
        ),
    );
    if (!pool.length)
      list.append(
        box(
          'emptyList',
          el('strong', {}, 'No matching questions'),
          el(
            'p',
            {},
            diag
              ? 'Try another source or a broader filter for unseen questions.'
              : 'Try another source or clear a filter.',
          ),
        ),
      );
    if (pool.length > pageSize)
      list.append(
        box(
          'bar',
          page
            ? btn('Previous page', () => {
                page--;
                refresh();
                list.scrollIntoView();
              })
            : null,
          el('span', {}, 'Page ' + (page + 1) + ' of ' + Math.ceil(pool.length / pageSize)),
          (page + 1) * pageSize < pool.length
            ? btn('Next page', () => {
                page++;
                refresh();
                list.scrollIntoView();
              })
            : null,
        ),
      );
  }
  function selectedReading() {
    const selected = source.value;
    const rows = sourceRows.filter((q) =>
      !selected || (selected === 'local' ? !q.bulk : q.sources?.includes(selected)));
    return readingDiagnostic(rows, seen);
  }
  function launchReading() {
    const { selected } = selectedReading();
    if (selected.length) start(selected, 'diagnostic', undefined, source.value);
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
  const begin = btn(diag ? 'Begin diagnostic' : 'Start set', launch, true);
  root.append(
    box(
      'card stack builder',
      box('bar filters', label('Search', search), label('Source', source)),
      el(
        'details',
        {
          class: 'filterPanel',
          open: Boolean(requestedSource) || [...params.keys()].some((k) => k in controls),
        },
        el('summary', {}, 'Filter questions'),
        filters,
      ),
      box('bar filters', label('Set size', count), diag ? null : label('Mode', mode), begin),
      smart,
      box('stack', readingCheck, readingCaption),
      readingLink,
    ),
    summary,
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
  if (!diag) {
    const editor = questionEditor({ taxonomy, all, go, save, start, toast });
    root.firstChild.append(editor);
    root.firstChild.classList.add('bankIntro');
  }
  refresh();
  return root;
}
