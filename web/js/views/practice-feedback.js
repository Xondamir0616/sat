import { request } from '../core/library.js';
import { categories, key } from '../core/model.js';
import { readingRationale, responseFeedback } from '../core/coaching.js';
import { el, box, label, select } from '../core/ui.js';
import { mathGuide } from './math-guide.js';

export function workedSolution(q, lang) {
  const explanation = q.explanation?.[lang] || q.explanation?.en;
  const guide = mathGuide(q, lang, true);
  const pdf = 'sourceKind' in q ? q.sourceKind === 'pdf' : !/\.json$/i.test(q.provenance?.author || '');
  if (!pdf || !q.collection || !q.sourcePages?.length)
    return box('stack', el('p', {}, explanation || 'The source has no explanation.'), guide);
  const sourceNote = readingRationale(q, q.correctOptionId);
  return box(
    'stack',
    sourceNote ? el('p', { class: 'reading' }, sourceNote) : null,
    originalSolution(q),
    guide,
    explanation
      ? el('details', {}, el('summary', {}, 'Read extracted solution text'), el('p', {}, explanation))
      : null,
  );
}

function originalSolution(q) {
  const output = box('stack');
  const page = select(q.sourcePages.map(String), String(q.sourcePages[0]), load);
  const pane = el(
    'details',
    {},
    el('summary', {}, 'View original worked solution'),
    q.sourcePages.length > 1 ? label('Solution page', page) : null,
    output,
  );
  let ticket = 0;
  async function load() {
    const id = ++ticket;
    output.textContent = 'Loading original page…';
    try {
      const blob = await request('page', { job: q.collection, n: page.value });
      if (id !== ticket || !pane.open || !pane.isConnected) return;
      const img = el('img', {
        class: 'questionImage',
        alt: 'Original question and worked solution on page ' + page.value,
      });
      const url = URL.createObjectURL(blob);
      img.onload = img.onerror = () => URL.revokeObjectURL(url);
      img.src = url;
      output.replaceChildren(img);
    } catch (e) {
      if (id === ticket)
        output.textContent =
          e.message === 'Unknown source page'
            ? 'This source page is unavailable in the local library.'
            : e.message;
    }
  }
  pane.ontoggle = () => {
    if (pane.open) load();
    else {
      ticket++;
      output.replaceChildren();
    }
  };
  return pane;
}

export function reviewStep(q, a, state, save, lessons) {
  if (a.isCorrect && !a.hintsUsed) return null;
  const row = state.errors[key(q)];
  const tip = responseFeedback(q, a.response, state.settings.language);
  const prompts = {
    'concept gap': lessons[q.skill]?.[0],
    interpretation:
      'Restate the question in your own words. Identify the target and each given condition.',
    calculation:
      'Recalculate the first step where your work differs from the solution. Check units and signs.',
    'grammar/vocabulary':
      'Read the complete sentence with your choice inserted. Check meaning, punctuation and agreement.',
    careless: 'Compare what you entered with your last written line and the quantity requested.',
    pacing: 'Identify the step that took longest. Try that step again with the worked solution closed.',
  };
  const detail = el('p', { 'aria-live': 'polite' }, prompts[row?.category] || '');
  const cause = select(categories, row?.category || 'unknown', async (v) => {
    await save((d) => {
      const entry = d.errors[key(q)];
      if (entry?.last === a.id) entry.category = v;
    }, false);
    detail.textContent = prompts[v] || '';
  });
  return box(
    'stack',
    tip ? el('p', {}, tip) : null,
    row?.last === a.id ? label('Where did you get stuck?', cause) : null,
    row?.last === a.id ? detail : null,
  );
}
