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
