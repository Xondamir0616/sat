import { el, box, btn, label, select } from './ui.js';
export function arithmetic(a, op, b) {
  if (!a.trim() || !b.trim() || !Number.isFinite(Number(a)) || !Number.isFinite(Number(b)))
    throw Error('Enter two finite numbers.');
  const x = Number(a),
    y = Number(b);
  let result;
  switch (op) {
    case '+':
      result = x + y;
      break;
    case '−':
      result = x - y;
      break;
    case '×':
      result = x * y;
      break;
    case '÷':
      result = x / y;
      break;
    case '^':
      result = x ** y;
      break;
    default:
      throw Error('Unknown operation.');
  }
  if (!Number.isFinite(result)) throw Error('This operation has no finite real result.');
  return Number(result.toPrecision(12));
}
export function mathTools(glossary = true) {
  const a = el('input', { type: 'number', step: 'any' }),
    b = a.cloneNode(),
    op = select(['+', '−', '×', '÷', '^'], '+'),
    out = el('output', { 'aria-live': 'polite' });
  return el(
    'details',
    {},
    el('summary', {}, 'Math tools'),
    box(
      'stack',
      el('h3', {}, 'Calculator'),
      label('First number', a),
      label('Operation', op),
      label('Second number', b),
      btn('Calculate', () => {
        try {
          out.textContent = String(arithmetic(a.value, op.value, b.value));
        } catch (e) {
          out.textContent = e.message;
        }
      }),
      out,
      el('h3', {}, 'Formula reference'),
      el(
        'p',
        {},
        'Circle: A = πr², C = 2πr. Triangle: A = bh/2. Cylinder: V = πr²h. Right triangle: a² + b² = c².',
      ),
      glossary ? el('h3', {}, 'Math glossary · EN / RU') : null,
      glossary
        ? el(
            'p',
            {},
            'Slope — угловой коэффициент. Intercept — отрезок, отсекаемый на оси. Radius — радиус. Area — площадь. Volume — объём. Ratio — отношение. Rate — скорость изменения. Mean — среднее арифметическое.',
          )
        : null,
    ),
  );
}
