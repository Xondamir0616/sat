import { readingRationale } from '../core/coaching.js';
import { box, el } from '../core/ui.js';

const authored = {
  "lab-001": [
    "D",
    "“Instead … started a weekly book exchange” links disruption with a new method of sharing.",
    "«Instead … started a weekly book exchange» связывает закрытие моста с новым способом обмена.",
    {
      "A": [
        "The closure makes repair sound natural.",
        "No replacement was built in the passage; residents started an exchange.",
        "После закрытия моста ремонт кажется логичным.",
        "О новом мосте ничего нет: жители организовали обмен."
      ],
      "B": [
        "Fewer visits can look like falling interest.",
        "“More books circulated” shows the books did not fall out of use.",
        "Меньше визитов можно принять за потерю интереса.",
        "«More books circulated» показывает, что книг стало ходить больше."
      ],
      "C": [
        "A successful exchange sounds like it could bring visitors back.",
        "“Library visits fell” states the opposite.",
        "Успешный обмен мог бы вернуть посетителей.",
        "«Library visits fell» прямо говорит об обратном."
      ]
    }
  ],
  "lab-002": [
    "C",
    "“Only the mineral-fed moss formed capsules” supports the association in this trial, not a universal rule.",
    "«Only the mineral-fed moss formed capsules» верно только для описанного опыта, не для всех видов.",
    {
      "A": [
        "Both capsules and leaves are mentioned.",
        "The mineral-fed group formed capsules and grew leaves, so one did not exclude the other.",
        "Упомянуты и коробочки, и листья.",
        "У группы с минералами были и коробочки, и новые листья."
      ],
      "B": [
        "“Only” sounds like a general restriction.",
        "It describes the groups in this trial, not all moss species.",
        "Слово «only» похоже на общий запрет.",
        "Оно относится к двум группам опыта, а не ко всем мхам."
      ],
      "D": [
        "Minerals mattered to one outcome.",
        "“Both groups grew new leaves” rules out the claim about leaves.",
        "Минералы важны для одного результата.",
        "«Both groups grew new leaves» опровергает утверждение о листьях."
      ]
    }
  ],
  "lab-003": [
    "B",
    "“To a single curve” shows reduction to a simpler design.",
    "«To a single curve» показывает, что эскиз свели к одной линии.",
    {
      "A": [
        "Removing details can resemble hiding them.",
        "The result is a new, simpler design, not details hidden from view.",
        "Убранные детали можно принять за скрытые.",
        "Описан упрощённый эскиз, а не спрятанные детали."
      ],
      "C": [
        "The artist reused the same subject.",
        "“Later … to a single curve” describes a change, not a copy.",
        "Объект рисунка остался тем же.",
        "«Later … to a single curve» указывает на переделку, не копирование."
      ],
      "D": [
        "“Broad wings” suggests size changes.",
        "The later sketch has one curve instead of broad wings: fewer features, not more.",
        "«Broad wings» наводит на мысль о размере.",
        "В новом эскизе одна линия вместо крыльев: деталей меньше."
      ]
    }
  ],
  "lab-004": [
    "A",
    "“However” introduces a discovery, and “omitted a sheltered cove” explains how it challenges the maps.",
    "«However» вводит находку, а «omitted a sheltered cove» объясняет, почему карты под вопросом.",
    {
      "B": [
        "Maps are the subject of the first sentence.",
        "The diver found steps; the passage never describes the mapmaking process.",
        "Первое предложение про карты.",
        "Дайвер нашёл ступени: о том, как чертили карты, ничего нет."
      ],
      "C": [
        "Both sentences concern the same coast.",
        "“Omitted a sheltered cove” introduces a different coastline.",
        "Оба предложения описывают один берег.",
        "«Omitted a sheltered cove» указывает на пропущенную бухту."
      ],
      "D": [
        "Old maps and submerged steps suggest history.",
        "The sentence does not say when the steps were built.",
        "Старые карты и затопленные ступени задают исторический контекст.",
        "Предложение не сообщает дату строительства ступеней."
      ]
    }
  ],
  "lab-005": [
    "D",
    "Diagonal stretch explains why a tailor cuts at an angle: cause → decision.",
    "Растяжимость по диагонали объясняет крой под углом: причина → решение.",
    {
      "A": [
        "A transition could signal contrast.",
        "The tailor takes advantage of the stretch; there is no concession.",
        "Переход мог бы выражать уступку.",
        "Портной использует растяжимость; уступки нет."
      ],
      "B": [
        "Both facts could be true at the same time.",
        "The first fact explains the second, rather than locating it in time.",
        "Оба факта могут быть верны одновременно.",
        "Первый факт объясняет второй, а не задаёт его время."
      ],
      "C": [
        "The two sentences discuss different actions.",
        "The diagonal property motivates the action; the ideas do not oppose each other.",
        "Предложения описывают разные вещи.",
        "Свойство ткани объясняет выбор портного, а не противопоставлено ему."
      ]
    }
  ],
  "lab-006": [
    "C",
    "“Woven mesh” and “grooved metal plate” supply the contrast the question asks for.",
    "«Woven mesh» и «grooved metal plate» дают запрошенное различие.",
    {
      "A": [
        "This fact is in the notes.",
        "It names one tower’s storage, not a contrast in their collecting surfaces.",
        "Такой факт есть в заметках.",
        "Это резервуар одной башни, не сравнение способов сбора."
      ],
      "B": [
        "Different surfaces could produce different yields.",
        "The notes compare materials but give no quantities.",
        "Разные поверхности могли бы влиять на объём.",
        "Заметки называют материалы, но не дают объёмов."
      ],
      "D": [
        "It accurately describes both towers.",
        "It names a similarity, while the prompt asks for a difference.",
        "Вариант верно описывает обе башни.",
        "Это сходство, а в вопросе требуется различие."
      ]
    }
  ],
  "lab-007": [
    "B",
    "Both sides have a subject and verb; use “; however,” to join contrasting independent clauses.",
    "С обеих сторон есть подлежащее и сказуемое: «; however,» связывает самостоятельные части.",
    {
      "A": [
        "The first semicolon correctly separates the clauses.",
        "The second semicolon after “however” cannot separate it from its own clause.",
        "Первая точка с запятой правильно разделяет части.",
        "Вторая отрывает «however» от его предложения."
      ],
      "C": [
        "The comma after “however” looks right.",
        "The comma before it cannot join two independent clauses.",
        "Запятая после «however» выглядит правильно.",
        "Запятая до него не соединяет два самостоятельных предложения."
      ],
      "D": [
        "The contrast word fits the meaning.",
        "It does not supply punctuation between independent clauses.",
        "«However» подходит по смыслу.",
        "Без знака препинания самостоятельные части не разделены."
      ]
    }
  ],
  "lab-008": [
    "A",
    "The head noun “row,” not “tiles,” controls agreement. Singular subject → “marks.”",
    "Сказуемое согласуется с главным словом «row», не с «tiles»: единственное число → «marks».",
    {
      "B": [
        "“Tiles” is plural and sits next to the blank.",
        "“Of painted tiles” modifies the singular head noun “row.”",
        "Рядом с пропуском стоит множественное «tiles».",
        "«Of painted tiles» уточняет «row» в единственном числе."
      ],
      "C": [
        "Present perfect could describe something continuing now.",
        "“Have” is plural here, but the subject “row” is singular.",
        "Present perfect мог бы описывать сохраняющийся результат.",
        "«Have» не согласуется с единственным «row»."
      ],
      "D": [
        "An ongoing action is conceivable.",
        "Plural “were” does not agree with singular “row.”",
        "Можно представить длительное действие.",
        "«Were» не согласуется с единственным «row»."
      ]
    }
  ]
};
export function readingEvidence(q, choice, lang) {
  if (q?.section !== 'Reading and Writing' || q.type !== 'mcq') return null;
  const ru = lang === 'ru';
  const original = q.version === 1 && q.provenance?.kind === 'original' &&
    q.provenance?.author === 'SAT Training Lab (AI-assisted)' && !q.bulk && !q.collection && !q.sourceKind;
  const row = original && authored[q.id];
  if (row && row[0] === q.correctOptionId) {
    const detail = row[3][choice];
    return { key: row[ru ? 2 : 1], lure: detail?.[ru ? 2 : 0], defeats: detail?.[ru ? 3 : 1] };
  }
  const chosen = choice && choice !== q.correctOptionId;
  return {
    key: readingRationale(q, q.correctOptionId),
    defeats: chosen ? q.distractorExplanations?.[choice] || readingRationale(q, choice) : '',
    supplied: true,
    unavailable: chosen,
  };
}
export function readingReview(q, choice, lang) {
  const review = readingEvidence(q, choice, lang);
  if (!review) return null;
  const ru = lang === 'ru', wrong = choice && choice !== q.correctOptionId;
  const selectedText = wrong ? q.options?.find((o) => o.id === choice)?.text : '';
  return box('stack worked',
    el('h4', {}, wrong ? (ru ? 'Почему этот вариант не подходит' : 'Why this option did not work')
      : (ru ? 'Доказательство ответа' : 'Evidence for the answer')),
    selectedText ? el('p', {}, choice + '. ' + selectedText) : null,
    review.lure ? el('p', {}, (ru ? 'Почему мог привлечь: ' : 'Why it looked plausible: ') + review.lure) : null,
    review.defeats ? el('p', {}, (review.supplied ? (ru ? 'Пояснение из источника: ' : 'Source explanation: ')
      : (ru ? 'Что его опровергает: ' : 'What rules it out: ')) + review.defeats) : null,
    review.supplied && review.unavailable && !review.defeats ? el('p', {}, ru
      ? 'В источнике нет отдельного пояснения к выбранному варианту. Сверь его с текстом и исходным разбором.'
      : 'The source has no separate explanation for this choice. Compare it with the text and original solution.') : null,
    review.key ? el('p', {}, (ru ? 'Почему ключ подходит: ' : 'Why the key fits: ') + review.key) : null,
  );
}
