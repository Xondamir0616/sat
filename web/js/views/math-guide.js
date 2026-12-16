import { mathGuideFor, mathGuideSource } from '../core/math-guides.js';
import { el, box } from '../core/ui.js';

export function mathGuide(q, lang, compact = false) {
  const guide = mathGuideFor(q, lang);
  if (!guide) return null;
  const ru = lang === 'ru';
  const words = ru
    ? ['Другой пример по этому навыку', 'Почему работает', 'Подсказка', 'Показать решение', 'Типичная ошибка', 'Теперь попробуй сам', 'Ответ для самопроверки', 'Навык в программе SAT']
    : ['A different example for this skill', 'Why it works', 'Hint', 'Show solution', 'Common trap', 'Try it yourself', 'Answer for self-check', 'SAT skill reference'];
  const details = (heading, ...contents) =>
    el('details', {}, el('summary', {}, heading), ...contents);
  const body = [
    el('p', {}, el('strong', {}, words[1] + ': '), guide.concept),
    el('p', { class: 'reading' }, guide.problem),
    details(words[2], el('p', {}, guide.hint)),
    details(words[3], el('ol', {}, guide.steps.map((step) => el('li', {}, step))),
      el('p', {}, el('strong', {}, words[4] + ': '), guide.trap)),
    el('h4', {}, words[5]),
    el('p', { class: 'reading' }, guide.practice),
    details(words[6], el('p', {}, guide.check)),
    el('a', { href: mathGuideSource, target: '_blank', rel: 'noopener noreferrer' }, words[7]),
  ];
  return compact
    ? details(words[0], box('stack', ...body))
    : box('worked stack', el('h3', {}, words[0]), ...body);
}
