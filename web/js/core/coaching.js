import { grade, rational } from './model.js';

export function hintsFor(q, lessons) {
  if (q.hints?.length) return q.hints;
  const method = lessons[q.skill]?.[0];
  return method
    ? [
        method,
        q.section === 'Math'
          ? 'Write the quantity requested beside your result. Check the sign and units against the original question.'
          : 'Return to the exact sentence or data point that supports your choice. Check each remaining option against it.',
      ]
    : [];
}

export function readingRationale(q, letter) {
  if (q.section !== 'Reading and Writing' || !/^[A-D]$/.test(letter)) return '';
  const text = (q.explanation?.en || '').replace(/\s+/g, ' ').trim();
  const headings = [
    ...text.matchAll(
      /(?:^|(?<=[.!?])\s+)Choices? ([A-D](?:(?:,? and |, )[A-D])*) (?:is|are) (the best answer|correct|incorrect|not the best answer)\b/g,
    ),
  ];
  for (const [index, m] of headings.entries()) {
    const correct = m[2] === 'correct' || m[2] === 'the best answer';
    if (correct !== (letter === q.correctOptionId) || !m[1].match(/[A-D]/g).includes(letter)) continue;
    return text.slice(m.index, headings[index + 1]?.index).trim();
  }
  return '';
}

// Imported explanations often name a distractor but provide no separate note for it.
function choiceFeedback(q, response, ru) {
  const rationale = (q.explanation?.en || '').replace(/\s+/g, ' ');
  const headings = [
    ...rationale.matchAll(/\bChoices? ([A-D](?:(?:,? and |, )[A-D])*) (?:is|are) (in)?correct\b/g),
  ];
  for (const [index, heading] of headings.entries()) {
    if (!heading[2] || !heading[1].match(/[A-D]/g).includes(response)) continue;
    // Normalizing whitespace for topic matching tolerates split words in the PDF text layer.
    const note = rationale
      .slice(heading.index, headings[index + 1]?.index)
      .split(/Alternate approach/i)[0];
    const words = note.toLowerCase().replace(/\s+/g, '');
    const checks = [
      [
        /intercept|slope/,
        'Recheck the slope and intercept in your equation.',
        'Сверь наклон и точку пересечения с осью в своём уравнении.',
      ],
      [
        /inequalit/,
        'Check the direction of the inequality and test a boundary value.',
        'Проверь направление неравенства и подставь граничное значение.',
      ],
      [
        /percent/,
        'Identify the value that represents 100% and check the multiplier.',
        'Определи, какая величина принята за 100%, и проверь множитель.',
      ],
      [
        /denominator|reciprocal/,
        'Check the numerator and denominator before simplifying.',
        'Проверь числитель и знаменатель до сокращения дроби.',
      ],
      [
        /systemof|solvingthesystem/,
        'Substitute your values into each equation or inequality in the system.',
        'Подставь свои значения в каждое уравнение или неравенство системы.',
      ],
      [
        /calculation|arithmetic/,
        'Recalculate one step at a time and compare it with the worked solution.',
        'Повтори вычисления по шагам и сравни каждый шаг с разбором.',
      ],
    ];
    const check = checks.find(([pattern]) => pattern.test(words));
    if (check)
      return ru
        ? 'Для варианта ' + response + '. ' + check[2]
        : 'For choice ' + response + ', try this check. ' + check[1];
  }
  return '';
}

export function responseFeedback(q, response, lang = 'en') {
  const ru = lang === 'ru';
  if (!response)
    return ru
      ? 'Попробуй назвать, что нужно найти, прежде чем открыть решение.'
      : 'Before reading the solution, identify the quantity or claim the question asks for.';
  if (grade(q, response)) return '';
  if (q.type === 'mcq') {
    return (
      q.distractorExplanations?.[response] ||
      (q.section === 'Reading and Writing'
        ? readingRationale(q, response)
        : choiceFeedback(q, response, ru)) ||
      (ru
        ? 'Сравни выбранный вариант с ключом. Какое условие они выполняют по-разному?'
        : 'Compare your choice with the keyed choice. Which condition distinguishes them?')
    );
  }
  const value = rational(response);
  if (!value)
    return ru
      ? 'Проверь формат ввода: целое число, десятичная дробь с точкой или дробь вида 3/7.'
      : 'Check the entry format: use an integer, a decimal with a point, or a fraction such as 3/7.';
  const [numerator, denominator] = value;
  for (const key of q.acceptedResponses) {
    const expected = rational(key);
    if (!expected) continue;
    const [keyNumerator, keyDenominator] = expected;
    const entered = numerator * keyDenominator;
    const accepted = keyNumerator * denominator;
    if (entered === -accepted)
      return ru
        ? 'Твой ответ отличается от допустимого только знаком. Проверь знак в последнем преобразовании.'
        : 'Your answer has the magnitude of an accepted value and the opposite sign. Check the sign in your last step.';
    if (numerator * keyNumerator === keyDenominator * denominator)
      return ru
        ? 'Твой ответ обратен одному из допустимых. Проверь, какую величину делишь на какую.'
        : 'Your answer is the reciprocal of an accepted value. Check which quantity belongs in the numerator.';
    if (entered === 100n * accepted || 100n * entered === accepted)
      return ru
        ? 'Твой ответ отличается от допустимого в 100 раз. Проверь, нужна доля или проценты.'
        : 'Your answer differs from an accepted value by a factor of 100. Check whether a percentage or a proportion was requested.';
  }
  return ru
    ? 'Сверь своё первое уравнение или промежуточный результат с разбором. На каком шаге значения расходятся?'
    : 'Compare your first equation or intermediate value with the worked solution. Where do the two calculations first differ?';
}
