export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((x) => x != null));
  return node;
}
export const box = (cls, ...xs) => el('div', { class: cls }, ...xs);
export const btn = (label, fn, primary = false) =>
  el('button', { class: primary ? 'primary' : '', onclick: fn }, label);
export const title = (name, desc) => box('intro', el('h1', {}, name), el('p', {}, desc));
export function label(name, input) {
  input.setAttribute('aria-label', name);
  return el('label', {}, name, input);
}
export function select(values, value, change) {
  const node = el(
    'select',
    {},
    values.map((x) => el('option', { value: x }, x)),
  );
  node.value = value;
  if (change) node.onchange = () => change(node.value);
  return node;
}
export function download(name, value) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
  );
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function diagram() {
  const c = el('canvas', { 'aria-hidden': 'true', width: 500, height: 300 });
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.strokeStyle = '#73907d';
  ctx.lineWidth = 0.7;
  for (let x = 0; x < 500; x += 25) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 300);
    ctx.stroke();
  }
  for (let y = 0; y < 300; y += 25) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(500, y);
    ctx.stroke();
  }
  ctx.translate(265, 150);
  ctx.rotate(-0.45);
  for (let i = 0; i < 17; i++) {
    ctx.strokeStyle = i % 4 ? '#b1cb8c' : '#e2f1a4';
    ctx.beginPath();
    ctx.ellipse(0, 0, 130, 16 + i * 5, (Math.PI * i) / 20, 0, Math.PI * 2);
    ctx.stroke();
  }
  return c;
}
