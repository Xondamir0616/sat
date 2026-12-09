import { el, box, btn, title } from '../core/ui.js';

export function view({ bank, state, params, start, lessons }) {
  const available = Object.keys(lessons).filter((skill) => bank.some((q) => q.skill === skill));
  const skill = available.includes(params.get('skill')) ? params.get('skill') : available[0];
  const [method, example] = lessons[skill];
  const pool = bank.filter((q) => q.skill === skill);
  const section = pool[0].section;
  const unseen = pool.filter((q) => !state.attempts.some((a) => a.questionId === q.id));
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
  const lesson = el(
    'article',
    { class: 'card lesson' },
    el('span', { class: 'eyebrow' }, pool[0].domain),
    el('h2', {}, skill),
    el('p', { class: 'method' }, method),
    box('worked', el('h3', {}, 'Worked example'), el('p', { class: 'reading' }, example)),
    box(
      'lessonActions',
      btn('Practice this skill', () => start(unseen.length ? unseen : pool, 'practice'), true),
      el('small', {}, unseen.length + ' unseen · ' + pool.length + ' available'),
    ),
  );
  return box(
    'stack',
    title('Skill trainer', 'Choose a lesson, study its example, then try a question.'),
    sections,
    box('lessonGrid', library, lesson),
  );
}
