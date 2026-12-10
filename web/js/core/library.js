let libraryId;
async function headers(type) {
  if (!libraryId) {
    function initialize() {
      const key = localStorage.getItem('sat-library-id') || crypto.randomUUID().replaceAll('-', '');
      localStorage.setItem('sat-library-id', key);
      return key;
    }
    libraryId = navigator.locks
      ? await navigator.locks.request('sat-library-init', initialize)
      : initialize();
  }
  return { 'X-SAT-Library': libraryId, ...(type ? { 'Content-Type': type } : {}) };
}
export async function request(op, params = {}, body, type = 'application/json') {
  const response = await fetch('/api/library/' + op + '?' + new URLSearchParams(params), {
    method: body === undefined ? 'GET' : 'POST',
    headers: await headers(body === undefined ? null : type),
    body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
  });
  if (!response.ok) throw Error((await response.json()).error || 'Library unavailable');
  return response.headers.get('Content-Type') === 'image/png' ? response.blob() : response.json();
}
export async function summaries(term = '', collection = '') {
  const rows = [];
  for (;;) {
    const page = await request('catalog', { term, collection, offset: rows.length, limit: 500 });
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}
export async function hydrate(questions) {
  const selected = questions.filter((q) => q.bulk);
  if (!selected.length) return questions;
  const full = new Map();
  for (let i = 0; i < selected.length; i += 100) {
    const rows = await request(
      'lookup',
      {},
      { keys: selected.slice(i, i + 100).map((q) => [q.id, q.version]) },
    );
    for (const q of rows) full.set(q.id + '@' + q.version, q);
  }
  return questions.map((q) => (q.bulk ? full.get(q.id + '@' + q.version) : q));
}
export function images(q) {
  return (q.assets || []).map((a) => {
    const img = document.createElement('img');
    img.alt = a.alt;
    img.className = 'questionImage';
    img.loading = 'lazy';
    const observer = new IntersectionObserver(async (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      try {
        const url = URL.createObjectURL(await request('image', { id: a.image }));
        img.onload = img.onerror = () => URL.revokeObjectURL(url);
        img.src = url;
      } catch {
        img.alt += ' (image unavailable)';
      }
    });
    observer.observe(img);
    return img;
  });
}
