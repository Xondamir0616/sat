import { el, box, btn, label, select, title } from '../core/ui.js';
export function view({ bank, state, params, go, start, lessons }) {
  const available = Object.keys(lessons).filter((skill) => bank.some((q) => q.skill === skill));
  const skill = available.includes(params.get('skill')) ? params.get('skill') : available[0];
  const [method, example] = lessons[skill],
    pool = bank.filter((q) => q.skill === skill);
  const unseen = pool.filter((q) => !state.attempts.some((a) => a.questionId === q.id));
  return box(
    'stack',
    title('Skill trainer', 'Study one method, then apply it to a question.'),
    label(
      'Choose a skill',
      select(available, skill, (v) => go('trainer?skill=' + encodeURIComponent(v))),
    ),
    box(
      'card stack',
      el('small', {}, pool[0].domain),
      el('h2', {}, skill),
      el('p', {}, method),
      el('h3', {}, 'Worked example'),
      el('p', { class: 'reading' }, example),
      el('small', {}, unseen.length + ' unseen · ' + pool.length + ' available'),
      btn('Practice this skill', () => start(unseen.length ? unseen : pool, 'practice'), true),
    ),
  );
}
