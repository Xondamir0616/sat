import { currentBank, key } from './model.js';
import { reserved, sections, sizes } from './exam.js';

// Deterministic order within each topic, independent of upload order or history.
function rank(q) {
  let n = 2166136261;
  for (const c of q.id) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return n >>> 0;
}
function compare(a, b) {
  return rank(a) - rank(b) || (a.id < b.id ? -1 : a.id === b.id ? 0 : 1);
}
function fingerprint(q) {
  // Import Center already resolves duplicate IDs and bodies on publish.
  // Its paged catalog deliberately omits passages and answer keys.
  if (q.bulk) return 'library:' + q.id;
  const norm = (s) => s.trim().replace(/\s+/g, ' ');
  return JSON.stringify([norm(q.passage), norm(q.stem), (q.assets || []).map(a => a.image), (q.options || []).map(o => norm(o.text)).sort()]);
}

export function buildForms(all, imported, onlyImported = false) {
  const ids = new Set(imported.map(key));
  const eligible = currentBank(all).filter(q => !reserved(q) && (!onlyImported || q.bulk || ids.has(key(q))));
  return sections.map((section, index) => {
    const seen = new Set(), groups = new Map();
    for (const q of eligible.filter(q => q.section === section).sort(compare)) {
      const signature = fingerprint(q);
      if (seen.has(signature)) continue;
      seen.add(signature);
      const group = q.domain + '/' + q.difficulty;
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(q);
    }
    const size = sizes[index], count = Math.floor(seen.size / size);
    const modules = Array.from({length: count}, () => []);
    // Deal consecutive questions of the same domain and difficulty across forms.
    // Each form receives the same size, distributing remainders over the sequence.
    let pos = 0;
    if (count) {
      for (const group of [...groups.keys()].sort()) {
        const items = groups.get(group);
        const from = Math.round(pos * count * size / seen.size);
        pos += items.length;
        const to = Math.round(pos * count * size / seen.size);
        for (let i = from; i < to; i++) modules[i % count].push(items[i - from]);
      }
      const level = {easy: 1, medium: 2, hard: 3};
      for (const m of modules) m.sort((a,b) => level[a.difficulty] - level[b.difficulty] || compare(a,b));
    }
    return { modules, available: seen.size, remainder: seen.size % size };
  });
}

// Fixed forms are training sets, independent of the reviewed adaptive pools.
export function getForm(catalog, type, index) {
  if (!Number.isSafeInteger(index) || index < 0) throw Error('Unknown form number.');
  const pick = (section, number) => {
    const qs = catalog[section].modules[number];
    if (!qs || qs.length !== sizes[section]) throw Error('Not enough distinct questions for this form.');
    return qs;
  };
  if (type === 'complete') return [0, 1].map(s => [pick(s, 2 * index), pick(s, 2 * index + 1)]);
  if (![0, 1].includes(type)) throw Error('Unknown form type.');
  return [[pick(type, index)]];
}

export async function loadForm(catalog, type, index, hydrate) {
  const plan = getForm(catalog, type, index);
  const rows = plan.flat(2);
  const full = await hydrate(rows);
  if (full.length !== rows.length || rows.some((q,i) =>
      !full[i]?.stem || key(full[i]) !== key(q) || full[i].section !== q.section))
    throw Error('A question version is unavailable. Refresh the library before starting.');
  let offset = 0;
  return plan.map(section => section.map(module => {
    const start = offset;
    offset += module.length;
    return full.slice(start, offset);
  }));
}
