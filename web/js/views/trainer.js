import { el, box, btn, title, label } from '../core/ui.js';
import { mathGuide } from './math-guide.js';
import { satSources } from './sat-sources.js';

export function view({ bank, state, params, start, lessons }) {
  const available = [...new Set(bank.map((q) => q.skill))].sort(
    (a, b) => Number(!lessons[a]) - Number(!lessons[b]),
  );
  const skill = available.includes(params.get('skill')) ? params.get('skill') : available[0];
  const [method, example] = lessons[skill] || [];
  const pool = bank.filter((q) => q.skill === skill);
  const section = pool[0].section;
  const seen = new Set(state.attempts.map((a) => a.questionId));
  const unseen = pool.filter((q) => !seen.has(q.id));
  const link = (name) => '#/trainer?skill=' + encodeURIComponent(name);
  const topics = available.filter((name) => bank.some((q) => q.section === section && q.skill === name));
  const sections = box(
    'segments',
    ['Reading and Writing', 'Math'].map((name) => {
      const first = bank.find((q) => q.section === name && available.includes(q.skill));
      return el(
        'a',
        {
          href: link(name === section ? skill : first.skill),
          'aria-current': name === section ? 'true' : null,
        },
        name,
      );
    }),
  );
  const library = el(
    'details',
    { class: 'card library', open: matchMedia('(min-width: 721px)').matches },
    el('summary', {}, 'Lesson library', el('small', {}, topics.length + ' skills')),
    ...[...new Set(bank.filter((q) => q.section === section).map((q) => q.domain))].map((domain) =>
      box(
        'topicGroup',
        el('h3', {}, domain),
        topics
          .filter((name) => bank.some((q) => q.domain === domain && q.skill === name))
          .map((name) =>
            el('a', { href: link(name), 'aria-current': name === skill ? 'page' : null }, name),
          ),
      ),
    ),
  );
  const size = el('input', {
    type: 'number',
    min: 1,
    max: pool.length,
    required: true,
    value: Math.min(5, unseen.length || pool.length),
  });
  const lesson = el(
    'article',
    { class: 'card lesson' },
    el('span', { class: 'eyebrow' }, pool[0].domain),
    el('h2', {}, skill),
    method ? el('p', { class: 'method' }, method) : null,
    mathGuide(pool[0], state.settings.language) || (example
      ? box('worked', el('h3', {}, 'Worked example'), el('p', { class: 'reading' }, example))
      : null),
    box(
      'lessonActions',
      label('Set size', size),
      btn(
        'Practice this skill',
        () => {
          if (!size.reportValidity()) return;
          const questions = [...unseen, ...pool.filter((q) => seen.has(q.id))];
          start(questions.slice(0, Number(size.value)), 'practice');
        },
        true,
      ),
      el('small', {}, unseen.length + ' unseen · ' + pool.length + ' available'),
    ),
  );
  return box(
    'stack',
    title('Skill trainer', 'Choose a lesson, study its example, then try a question.'),
    sections,
    box('lessonGrid', library, lesson),
    section === 'Math' ? satSources(state.settings.language) : null,
  );
}
