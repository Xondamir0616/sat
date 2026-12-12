import { navIcon } from '../core/nav-icons.js';
import { el, box, btn, label, select, title } from '../core/ui.js';
import { request, images } from '../core/library.js';

const size = (n) => (n / 1048576).toFixed(1) + ' MiB';
const domainsFor = (taxonomy, section) =>
  Object.keys(taxonomy).filter((_, i) => !section || (section === 'Math') === i >= 4);

function reviewForm(q, job, n, taxonomy, refresh) {
  q = structuredClone(q);
  for (const k of ['assets', 'hints', 'sourcePages', 'options', 'acceptedResponses'])
    if (!Array.isArray(q[k])) q[k] = [];
  q.assets = q.assets.filter((a) => a && /^[a-f0-9]{64}$/.test(a.image));
  const fields = box('stack importFields');
  function field(name, key, value, area = false) {
    const node = el(area ? 'textarea' : 'input');
    node.value = value || '';
    node.oninput = () => {
      q[key] = node.value;
    };
    fields.append(label(name, node));
    return node;
  }
  field('Passage or student notes', 'passage', q.passage, true);
  field('Question stem', 'stem', q.stem, true);
  const section = select(['', 'Reading and Writing', 'Math'], q.section, () => {
    q.section = section.value;
    populate();
  });
  const domain = el('select'),
    skill = el('select');
  function opts(node, values, value) {
    node.replaceChildren(...['', ...values].map((v) => el('option', { value: v }, v)));
    node.value = values.includes(value) ? value : '';
  }
  function skills() {
    opts(skill, taxonomy[domain.value] || [], q.skill);
    q.skill = skill.value;
  }
  function populate() {
    opts(domain, domainsFor(taxonomy, section.value), q.domain);
    q.domain = domain.value;
    skills();
  }
  populate();
  domain.onchange = () => {
    q.domain = domain.value;
    skills();
  };
  skill.onchange = () => (q.skill = skill.value);
  const difficulty = select(['', 'easy', 'medium', 'hard'], q.difficulty, (v) => (q.difficulty = v));
  fields.append(
    box(
      'bar filters',
      label('Section', section),
      label('Domain', domain),
      label('Skill', skill),
      label('Difficulty', difficulty),
    ),
  );
  const type = select(['mcq', 'spr'], q.type === 'mcq' ? 'mcq' : 'spr', answers),
    keys = box('stack');
  fields.append(label('Response type', type), keys);
  function answers() {
    q.type = type.value;
    keys.replaceChildren();
    if (q.type === 'mcq') {
      q.options = [...'ABCD'].map((id, i) => ({ id, text: q.options?.[i]?.text || '' }));
      for (const o of q.options) {
        const input = el('textarea');
        input.value = o.text;
        input.oninput = () => (o.text = input.value);
        keys.append(label('Choice ' + o.id, input));
      }
      keys.append(
        label(
          'Correct choice',
          select(['', 'A', 'B', 'C', 'D'], q.correctOptionId || '', (v) => (q.correctOptionId = v)),
        ),
      );
      delete q.acceptedResponses;
    } else {
      const input = el('input');
      input.value = (q.acceptedResponses || []).join(', ');
      input.oninput = () =>
        (q.acceptedResponses = input.value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean));
      keys.append(label('Accepted numeric responses, separated by commas', input));
      delete q.correctOptionId;
      delete q.options;
    }
  }
  answers();
  const explanation = el('textarea');
  explanation.value = q.explanation?.en || '';
  explanation.oninput = () => (q.explanation = { ...q.explanation, en: explanation.value });
  fields.append(label('Original English explanation', explanation));
  const assets = box('stack', ...images(q)),
    alt = el('input', { placeholder: 'Diagram or formula description' });
  const verified = el('input', { type: 'checkbox' }),
    message = el('p', { 'aria-live': 'polite' });
  async function attach(blob) {
    if (!alt.value.trim()) throw Error('Enter a description for this image.');
    const result = await request('image', {}, blob, 'image/png');
    q.assets = [...(q.assets || []), { image: result.image, alt: alt.value.trim() }];
    assets.replaceChildren(...images(q));
    message.textContent = 'Crop attached to this draft.';
  }
  const file = el('input', {
    type: 'file',
    accept: 'image/png',
    onchange: async (e) => {
      try {
        if (e.target.files[0]) await attach(e.target.files[0]);
      } catch (err) {
        message.textContent = err.message;
      }
    },
  });
  fields.append(
    assets,
    label('Image description', alt),
    label('Attach answer-free PNG', file),
    btn('Clear attached images', () => {
      q.assets = [];
      assets.replaceChildren();
    }),
  );
  if (job.kind === 'pdf') {
    const canvas = el('canvas', { class: 'sourcePage', hidden: true }),
      page = select((q.sourcePages || []).map(String), String(q.sourcePages?.[0] || 1));
    let bitmap, anchor, rect;
    const ctx = canvas.getContext('2d');
    const point = (e) => {
      const r = canvas.getBoundingClientRect();
      return [
        Math.round(((e.clientX - r.left) * canvas.width) / r.width),
        Math.round(((e.clientY - r.top) * canvas.height) / r.height),
      ];
    };
    canvas.onpointerdown = (e) => {
      anchor = point(e);
      rect = null;
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (!anchor || !bitmap) return;
      const [x, y] = point(e);
      rect = [
        Math.min(x, anchor[0]),
        Math.min(y, anchor[1]),
        Math.abs(x - anchor[0]),
        Math.abs(y - anchor[1]),
      ];
      ctx.drawImage(bitmap, 0, 0);
      ctx.strokeStyle = '#d23316';
      ctx.lineWidth = 3;
      ctx.strokeRect(...rect);
    };
    canvas.onpointerup = canvas.onpointercancel = () => {
      anchor = null;
    };
    const ocr = el('textarea', { readonly: true, hidden: true, 'aria-label': 'OCR transcription' });
    fields.append(
      label('Source page', page),
      btn('Read this page with local OCR', async () => {
        try {
          ocr.value = (await request('ocr', { job: job.id, n: page.value })).text;
          ocr.hidden = false;
          message.textContent =
            'Check the transcription against the page before copying text into a field.';
        } catch (e) {
          message.textContent = e.message;
        }
      }),
      ocr,
      btn('View original page', async () => {
        try {
          const next = await createImageBitmap(await request('page', { job: job.id, n: page.value }));
          bitmap?.close();
          bitmap = next;
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          rect = null;
          ctx.drawImage(bitmap, 0, 0);
          canvas.hidden = false;
          message.textContent = 'Drag across the diagram or expression to select its bounds.';
        } catch (e) {
          message.textContent = e.message;
        }
      }),
      canvas,
      btn('Attach selected crop', async () => {
        try {
          if (!rect || rect[2] < 3 || rect[3] < 3) throw Error('Select a region on the page first.');
          const out = el('canvas', { width: rect[2], height: rect[3] });
          out.getContext('2d').drawImage(bitmap, ...rect, 0, 0, rect[2], rect[3]);
          await attach(await new Promise((r) => out.toBlob(r, 'image/png')));
        } catch (e) {
          message.textContent = e.message;
        }
      }),
    );
  }
  fields.append(
    label('I checked the wording, formatting, answer key and that images reveal no answers.', verified),
    btn(
      'Save verified draft',
      async () => {
        if (!verified.checked) {
          message.textContent = 'Check the source before saving.';
          return;
        }
        try {
          await request('edit', { job: job.id, n }, { question: q, verified: true });
          await refresh();
        } catch (e) {
          message.textContent = e.message;
        }
      },
      true,
    ),
    message,
  );
  return fields;
}

export function view({ taxonomy, signal, libraryChanged }) {
  const root = box(
    'stack',
    title(
      'Import Center',
      'Add local PDFs and question packs. Review the results before adding them to practice.',
    ),
  );
  const jobs = box('stack'),
    collections = box('stack'),
    detail = box('stack'),
    report = el('p', { 'aria-live': 'polite' });
  let timer,
    selected,
    offset = 0,
    status = '',
    ticket = 0,
    refreshTicket = 0;
  signal.addEventListener('abort', () => clearTimeout(timer));
  const expected = el('input', { type: 'number', min: 1, placeholder: 'Optional' });
  const section = select(['', 'Math', 'Reading and Writing'], '', defaults),
    domain = el('select'),
    skill = el('select');
  function defaults() {
    domain.replaceChildren(
      ...['', ...domainsFor(taxonomy, section.value)].map((s) => el('option', {}, s)),
    );
    domain.onchange();
  }
  domain.onchange = () =>
    skill.replaceChildren(...['', ...(taxonomy[domain.value] || [])].map((s) => el('option', {}, s)));
  defaults();
  const difficulty = select(['', 'easy', 'medium', 'hard'], '');
  const file = el('input', {
    type: 'file',
    multiple: true,
    accept: '.pdf,.json',
    onchange: (e) => upload([...e.target.files]),
  });
  const drop = box(
    'importDrop stack',
    navIcon('imports'),
    label('Choose files or drop PDFs and JSON packs here', file),
    el('small', {}, 'Your files stay on this computer. You choose what goes into practice.'),
  );
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add('dragging');
  };
  drop.ondragleave = () => drop.classList.remove('dragging');
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove('dragging');
    upload([...e.dataTransfer.files]);
  };
  async function upload(files) {
    if (!expected.reportValidity()) return;
    const errors = [];
    for (const f of files) {
      try {
        const kind = f.name.split('.').pop().toLowerCase();
        if (!['pdf', 'json'].includes(kind)) throw Error('Expected PDF or JSON');
        report.textContent = 'Uploading ' + f.name + ' · ' + size(f.size);
        await request(
          'upload',
          {
            kind,
            name: f.name,
            expected: expected.value,
            section: section.value,
            domain: domain.value,
            skill: skill.value,
            difficulty: difficulty.value,
          },
          f,
          kind === 'pdf' ? 'application/pdf' : 'application/json',
        );
        await refresh();
      } catch (e) {
        errors.push(f.name + ' — ' + e.message);
      }
    }
    file.value = '';
    report.textContent = errors.join(' · ') || 'Upload complete.';
  }
  async function action(op, job, body = {}) {
    try {
      const result = await request(op, { job: job.id }, body);
      if (op === 'reparse') {
        ticket++;
        selected = null;
        detail.replaceChildren();
        report.textContent = 'Processing the saved PDF again. The new preview appears first.';
      }
      if (op === 'confirm')
        report.textContent =
          Object.entries(result)
            .map(([name, n]) => name + ' ' + n)
            .join(' · ') || 'No additional questions were eligible. Check the review queue.';
      if (['confirm', 'toggle', 'remove'].includes(op)) libraryChanged();
      await refresh();
      if (selected?.id === job.id) {
        if (op === 'remove') {
          ticket++;
          selected = null;
          detail.replaceChildren();
        } else await preview(selected);
      }
    } catch (e) {
      report.textContent = e.message;
    }
  }
  async function preview(j, scroll = false) {
    const id = ++ticket;
    selected = j;
    try {
      const { counts, items, reviewReasons } = await request('candidates', {
        job: j.id,
        offset,
        status,
        limit: 10,
      });
      if (signal.aborted || id !== ticket) return;
      if (status && !counts[status]) {
        status = '';
        offset = 0;
        return preview(j, scroll);
      }
      const total = status ? counts[status] || 0 : Object.values(counts).reduce((a, b) => a + b, 0);
      if (offset && offset >= total) {
        offset = Math.max(0, Math.floor((total - 1) / 10) * 10);
        return preview(j, scroll);
      }
      detail.replaceChildren(
        el('h2', {}, j.name),
        el(
          'p',
          {},
          Object.entries(counts)
            .map(([k, v]) => k + ' ' + v)
            .join(' · '),
        ),
        reviewReasons.length
          ? el(
              'details',
              {},
              el('summary', {}, 'Why questions need review'),
              el('ul', {}, ...reviewReasons.map((r) => el('li', {}, r.count + ' · ' + r.reason))),
            )
          : null,
        label(
          'Review status',
          select(['All', ...Object.keys(counts)], status || 'All', (v) => {
            status = v === 'All' ? '' : v;
            offset = 0;
            preview(j);
          }),
        ),
      );
      for (const item of items) {
        const q = item.data,
          editor = el('details', {}, el('summary', {}, 'Review or edit question'));
        editor.ontoggle = () => {
          if (editor.open && editor.children.length === 1)
            editor.append(reviewForm(q, j, item.n, taxonomy, () => preview(j)));
        };
        detail.append(
          box(
            'card stack',
            el(
              'strong',
              {},
              '#' + item.n + ' · ' + item.status + (q.originalId ? ' · ' + q.originalId : ''),
            ),
            el(
              'small',
              {},
              [
                q.section,
                q.skill,
                ...(Array.isArray(q.sourcePages) && q.sourcePages.length
                  ? ['Pages ' + q.sourcePages.join(', ')]
                  : []),
              ]
                .filter(Boolean)
                .join(' · '),
            ),
            el('p', { class: 'sourceText' }, q.stem || 'Unrecognized question'),
            ...images(q),
            item.reason ? el('p', {}, item.reason) : null,
            editor,
          ),
        );
      }
      detail.append(
        box(
          'bar',
          offset
            ? btn('Previous page', () => {
                offset -= 10;
                preview(j, true);
              })
            : null,
          offset + 10 < total
            ? btn('Next page', () => {
                offset += 10;
                preview(j, true);
              })
            : null,
          btn('Confirm eligible questions', () => action('confirm', j), true),
        ),
      );
      if (scroll) detail.scrollIntoView();
    } catch (e) {
      report.textContent = e.message;
    }
  }
  async function refresh() {
    const current = ++refreshTicket;
    clearTimeout(timer);
    try {
      const [list, sets] = await Promise.all([request('jobs'), request('collections')]);
      if (signal.aborted || current !== refreshTicket) return;
      jobs.replaceChildren(
        ...list.map((j) =>
          box(
            'card stack sourceCard',
            box('bar', navIcon('book'), el('strong', {}, j.name)),
            el(
              'p',
              {},
              size(j.size) +
                ' · ' +
                (j.state === 'published' && !sets.some((c) => c.id === j.id && c.count)
                  ? 'Review needed'
                  : j.state) +
                ' · ' +
                j.processed +
                (j.total ? ' / ' + j.total : '') +
                (j.kind === 'pdf' ? ' pages' : ' items') +
                ' · ' +
                j.found +
                ' candidates' +
                (j.expected ? ' / ' + j.expected + ' expected' : '') +
                (j.state === 'running' && j.kind === 'pdf' && j.processed === j.total
                  ? ' · ' + j.prepared + ' prepared for preview'
                  : '') +
                ' · ' +
                (sets.find((c) => c.id === j.id)?.count || 0) +
                ' in practice',
            ),
            ['running', 'queued'].includes(j.state)
              ? el('progress', j.total ? { max: j.total, value: j.processed } : {}, j.processed)
              : null,
            j.error ? el('p', {}, j.error) : null,
            box(
              'bar',
              ['preview', 'published'].includes(j.state)
                ? btn('Preview questions', () => {
                    offset = 0;
                    status = '';
                    preview(j, true);
                  })
                : null,
              ['running', 'queued'].includes(j.state)
                ? btn('Pause import', () => action('cancel', j))
                : null,
              j.kind === 'pdf' && ['preview', 'published', 'failed'].includes(j.state)
                ? btn('Reprocess saved PDF', () => action('reparse', j))
                : null,
              ['paused', 'failed'].includes(j.state)
                ? btn('Resume import', () => action('resume', j))
                : null,
              !['running', 'queued'].includes(j.state)
                ? btn('Remove source', () => {
                    if (confirm('Remove this source and its drafts? Attempt history is kept.'))
                      action('remove', j);
                  })
                : null,
            ),
          ),
        ),
      );
      collections.replaceChildren(
        ...sets.map((c) =>
          box(
            'questionRow spread',
            el('strong', {}, c.name + ' · ' + c.count),
            c.enabled && c.count
              ? el(
                  'a',
                  { href: '#/bank?mode=smart&source=' + encodeURIComponent(c.id) },
                  'Practice this collection',
                )
              : null,
            btn(c.enabled ? 'Disable collection' : 'Enable collection', () =>
              action('toggle', c, { enabled: !c.enabled }),
            ),
          ),
        ),
      );
      if (list.some((j) => ['queued', 'running'].includes(j.state))) timer = setTimeout(refresh, 900);
    } catch (e) {
      report.textContent = e.message;
    }
  }
  root.append(
    box(
      'card stack',
      drop,
      el(
        'details',
        {},
        el('summary', {}, 'Import options'),
        box(
          'bar filters',
          label('Expected questions per file', expected),
          label('Section if missing', section),
          label('Domain if missing', domain),
          label('Skill if missing', skill),
          label('Difficulty if missing', difficulty),
        ),
      ),
      report,
    ),
    box('stack importGroup', el('h2', {}, 'Sources'), jobs),
    detail,
    box('stack importGroup', el('h2', {}, 'Practice collections'), collections),
  );
  refresh();
  return root;
}
