import { box, el } from '../core/ui.js';

const resources = [
  ['The Official SAT Study Guide, Second Edition', 'https://academic.macmillan.com/academictrade/9781457316845/theofficialsatstudyguidesecondedition/',
    'College Board · ISBN 9781457316845 · издательская карточка; книга не включена в приложение.',
    'College Board · ISBN 9781457316845 · publisher listing; the book is not included in this app.'],
  ['Bluebook', 'https://satsuite.collegeboard.org/practice/practice-tests/bluebook',
    'Бесплатный адаптивный пробник с баллом в шкале SAT на совместимом устройстве.',
    'Free adaptive practice with a scaled SAT practice score on a supported device.'],
  ['Printable SAT Practice Tests (PDF)', 'https://satsuite.collegeboard.org/practice/practice-tests/paper',
    'Бесплатные PDF можно скачать и открыть на Linux. Бумажный формат не адаптивный.',
    'Free PDFs can be downloaded and opened on Linux. Paper practice is not adaptive.'],
  ['Student Question Bank', 'https://satsuite.collegeboard.org/practice/student-question-bank',
    'Бесплатные задания с фильтрами по навыку и сложности.',
    'Free questions with skill and difficulty filters.'],
];

export function satSources(lang) {
  const ru = lang === 'ru';
  return box('card stack',
    el('h2', {}, ru ? 'Официальные материалы College Board' : 'Official College Board resources'),
    el('p', {}, ru
      ? 'Это список источников, а не содержимое книг. Ссылки требуют интернета; задания Training Lab работают офлайн. Training Lab не связан с College Board.'
      : 'These are references, not copies of the materials. Links require internet; Training Lab practice works offline. Training Lab is not affiliated with College Board.'),
    el('ul', {}, resources.map(([name, href, russian, english]) =>
      el('li', {}, el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, name),
        el('p', {}, ru ? russian : english)))),
  );
}
