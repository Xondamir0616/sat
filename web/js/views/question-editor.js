import { el, box, btn, label, select } from '../core/ui.js';
import { validatePack } from '../core/model.js';

export function questionEditor({ taxonomy, all, save, go, start, toast }) {
  const root = el(
    'details',
    { class: 'card importPanel' },
    el('summary', {}, 'Add a question from text or PDF'),
  );
  const sourceText = el('textarea', { rows: 6, placeholder: 'Paste text here, or choose a PDF above.' });
  const status = el('p', { 'aria-live': 'polite' }),
    pdf = el('input', { type: 'file', accept: '.pdf,application/pdf' });
  pdf.onchange = async () => {
    const file = pdf.files[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      status.textContent = 'Choose a PDF smaller than 8 MiB.';
      return;
    }
    pdf.disabled = true;
    status.textContent = 'Reading selectable text…';
    try {
      const r = await fetch('/api/pdf/text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/pdf' },
        body: file,
      });
      if (r.status === 429) throw Error('Wait a minute before importing another file.');
      const result = await r.json();
      if (!r.ok) throw Error(result.error);
      sourceText.value = result.text;
      status.textContent =
        'First 20 pages at most. Select the text of one question below.' +
        (result.clipped ? ' Text truncated.' : '');
    } catch (e) {
      status.textContent = e.message;
    } finally {
      pdf.disabled = false;
    }
  };
  const source = el('input', {
    required: true,
    placeholder: 'My worksheet or source title',
    maxlength: 160,
  });
  const passage = el('textarea', { maxlength: 12000 }),
    stem = el('textarea', { required: true, maxlength: 6000 });
  const options = 'ABCD'
    .split('')
    .map((k) => el('input', { required: true, maxlength: 6000, 'aria-label': 'Choice ' + k }));
  const correct = select(['', ...'ABCD'], ''),
    number = el('input', { maxlength: 24 }),
    rationale = el('textarea', { required: true, maxlength: 6000 });
  const type = select(['Multiple choice', 'Numeric response'], 'Multiple choice', update),
    domain = select(Object.keys(taxonomy), Object.keys(taxonomy)[0], changeDomain);
  const skill = el('select'),
    difficulty = select(['easy', 'medium', 'hard'], 'medium');
  const mc = box(
    'stack',
    ...options.map((o, i) => label('Choice ' + 'ABCD'[i], o)),
    label('Correct choice', correct),
  );
  const spr = label('Correct number or fraction', number);
  function update() {
    const numeric = type.value === 'Numeric response';
    correct.required = !numeric;
    mc.hidden = numeric;
    spr.hidden = !numeric;
    number.required = numeric;
    options.forEach((o) => (o.required = !numeric));
  }
  function changeDomain() {
    skill.replaceChildren(...taxonomy[domain.value].map((s) => el('option', { value: s }, s)));
    const math = Object.keys(taxonomy).indexOf(domain.value) >= 4;
    type.options[1].disabled = !math;
    if (!math) type.value = 'Multiple choice';
    update();
  }
  changeDomain();
  const copy = btn('Use selected question text', () => {
    const selected =
      sourceText.value.slice(sourceText.selectionStart, sourceText.selectionEnd) || sourceText.value;
    if (!selected.trim()) {
      status.textContent = 'Paste or select one question first.';
      return;
    }
    const parts = selected.trim().split(/^\s*([A-D])[.)]\s+/gm);
    if (parts.length === 9 && [1, 3, 5, 7].every((idx, i) => parts[idx] === 'ABCD'[i])) {
      stem.value = parts[0].trim();
      options.forEach((o, i) => (o.value = parts[2 + i * 2].trim()));
    } else stem.value = selected.trim();
    status.textContent = 'Check the wording, choices and answer against your source.';
    stem.focus();
  });
  const form = el(
    'form',
    { class: 'stack' },
    label('Source title', source),
    box('grid', label('Domain', domain), label('Skill', skill), label('Difficulty', difficulty)),
    label('Question format', type),
    label('Reading passage (optional)', passage),
    label('Question', stem),
    mc,
    spr,
    label('Answer explanation (in your preferred language)', rationale),
    el('button', { class: 'primary' }, 'Save question to bank'),
  );
  const savedActions = box('bar');
  const submit = form.querySelector('button');
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    const math = Object.keys(taxonomy).indexOf(domain.value) >= 4,
      isMC = type.value === 'Multiple choice';
    const q = {
      id: 'personal-' + crypto.randomUUID(),
      version: 1,
      type: isMC ? 'mcq' : 'spr',
      section: math ? 'Math' : 'Reading and Writing',
      domain: domain.value,
      skill: skill.value,
      difficulty: difficulty.value,
      passage: passage.value.trim(),
      stem: stem.value.trim(),
      explanation: { en: rationale.value.trim(), ru: rationale.value.trim() },
      hints: [],
      assets: [],
      tags: [],
      provenance: {
        author: source.value.trim(),
        kind: 'personal import',
        license: 'Personal study copy',
        reviewStatus: 'draft',
        sourceUrl: null,
      },
    };
    if (isMC) {
      q.correctOptionId = correct.value;
      q.options = options.map((o, i) => ({ id: 'ABCD'[i], text: o.value.trim() }));
      q.distractorExplanations = Object.fromEntries(
        q.options
          .filter((o) => o.id !== correct.value)
          .map((o) => [o.id, 'See the explanation supplied with this question.']),
      );
    } else q.acceptedResponses = [number.value.trim()];
    try {
      validatePack({ schemaVersion: 1, questions: [q] }, taxonomy, all);
      await save((d) => {
        d.imported.push(q);
      }, false);
      toast('Question added to your practice bank.');
      form.hidden = true;
      copy.hidden = true;
      savedActions.replaceChildren(
        btn('Practice saved question', () => start([q], 'practice'), true),
        btn('Add next from this source', () => {
          [passage, stem, number, rationale, correct, ...options].forEach((input) => (input.value = ''));
          form.hidden = false;
          copy.hidden = false;
          submit.disabled = false;
          savedActions.replaceChildren();
          sourceText.focus();
        }),
        btn('View updated bank', () => go('bank?skill=' + encodeURIComponent(q.skill))),
      );
      savedActions.querySelector('button').focus();
    } catch (e) {
      submit.disabled = false;
      status.textContent = e.message;
    }
  };
  root.append(
    box(
      'stack',
      el(
        'p',
        {},
        'Use your own or permitted material. Import one text question at a time; verify its key before saving.',
      ),
      label('Choose a text PDF (optional)', pdf),
      label('Source text', sourceText),
      copy,
      status,
      form,
      savedActions,
    ),
  );
  return root;
}
