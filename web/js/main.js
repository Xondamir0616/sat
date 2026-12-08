import { openStore } from './core/db.js';
import { currentBank, validatePack, makeSession, record } from './core/model.js';
import { el } from './core/ui.js';
const main = document.querySelector('main'),
  warning = document.querySelector('#warning');
const pages = {
  dashboard: ['Overview', '▦'],
  trainer: ['Skill trainer', '◇'],
  bank: ['Question bank', '▤'],
  diagnostic: ['Diagnostic', '◎'],
  session: ['Practice session', '✎'],
  errors: ['Error Lab', '↻'],
  analytics: ['Analytics', '▥'],
  planner: ['Study planner', '▦'],
  exam: ['Exam simulator', '◷'],
  settings: ['Settings', '⚙'],
};
const groups = [
  ['Workspace', ['dashboard', 'planner', 'analytics']],
  ['Training', ['trainer', 'bank', 'diagnostic', 'session', 'errors', 'exam']],
  ['Preferences', ['settings']],
];
const nav = document.querySelector('nav');
for (const [name, ids] of groups) {
  nav.append(el('div', { class: 'navgroup' }, name));
  for (const id of ids)
    nav.append(
      el(
        'a',
        { href: '#/' + id },
        el('span', { class: 'icon', 'aria-hidden': 'true' }, pages[id][1]),
        pages[id][0],
      ),
    );
}
let renderId = 0,
  controller,
  store,
  builtin,
  taxonomy,
  lessons,
  state;
const go = (route) => {
  if (location.hash === '#/' + route) render();
  else location.hash = '/' + route;
};
let toastTimer;
function toast(msg) {
  const n = document.querySelector('#toast');
  n.textContent = msg;
  n.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (n.hidden = true), 3500);
}
window.addEventListener('unhandledrejection', (e) => {
  warning.hidden = false;
  warning.textContent = e.reason?.message || 'Unable to complete this operation.';
});
async function save(fn, refresh = true) {
  state = await store(fn);
  if (refresh) await render();
}
async function start(qs, mode) {
  if (!qs.length) {
    toast('No matching questions.');
    return;
  }
  const previous = state.session?.id;
  if (
    state.session &&
    !state.session.done &&
    !confirm('Replace the current set? Submitted attempts will be kept.')
  )
    return;
  await save((s) => {
    if (s.session?.id !== previous)
      throw Error('Session changed in another tab. Refresh and try again.');
    s.session = makeSession(qs, mode, crypto.randomUUID(), Date.now());
    if (mode === 'timed') s.session.deadline = Date.now() + qs.length * 90000;
  }, false);
  go('session');
}
async function render() {
  const ticket = ++renderId;
  controller?.abort();
  controller = new AbortController();
  const [raw, search = ''] = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('?');
  const route = Object.hasOwn(pages, raw) ? raw : 'dashboard';
  const signal = controller.signal;
  state = await store();
  if (state.session?.deadline && !state.session.done && Date.now() >= state.session.deadline) {
    state = await store((s) => {
      const t = s.session;
      if (t?.deadline && Date.now() >= t.deadline && !t.done) {
        t.questions.forEach((_, i) => record(s, t, i, t.deadline));
        t.done = true;
      }
    });
  }
  if (ticket !== renderId) return;
  const module = await import(
    route === 'session'
      ? './views/session.js'
      : route === 'bank' || route === 'diagnostic'
        ? './views/bank.js'
        : route === 'trainer'
          ? './views/trainer.js'
          : route === 'settings'
            ? './views/settings.js'
            : './views/workspace.js'
  );
  if (ticket !== renderId) return;
  const all = [...builtin, ...state.imported],
    bank = currentBank(all);
  const view = module.view({
    route,
    params: new URLSearchParams(search),
    state,
    bank,
    all,
    taxonomy,
    lessons,
    save,
    start,
    go,
    toast,
    render,
    signal,
  });
  main.replaceChildren(view);
  document.querySelector('#crumb').textContent = pages[route][0];
  nav.querySelectorAll('a').forEach((a) => {
    if (a.hash === '#/' + route) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  document.body.classList.remove('open');
  if (route !== 'session') document.body.removeAttribute('data-focus');
  document.title = pages[route][0] + ' · SAT Training Lab';
}
const dialog = document.querySelector('#palette'),
  query = document.querySelector('#query');
function matches() {
  document.querySelector('#matches').replaceChildren(
    ...Object.entries(pages)
      .filter(([, v]) => v[0].toLowerCase().includes(query.value.toLowerCase()))
      .map(([id, v]) => el('a', { href: '#/' + id, onclick: () => dialog.close() }, v[0])),
  );
}
function palette() {
  if (dialog.open) {
    dialog.close();
    return;
  }
  query.value = '';
  matches();
  dialog.showModal();
  query.focus();
}
query.oninput = matches;
document.querySelector('#search').onclick = palette;
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    palette();
  }
});
document.querySelector('#menu').onclick = () => document.body.classList.toggle('open');
document.querySelector('.skip').onclick = (e) => {
  e.preventDefault();
  main.focus();
};
try {
  const read = async (name) => {
    const r = await fetch('/data/' + name + '.json');
    if (!r.ok) throw Error('Missing ' + name);
    return r.json();
  };
  const [pack, t, l, db] = await Promise.all([
    read('questions'),
    read('taxonomy'),
    read('lessons'),
    openStore((msg) => {
      warning.textContent = msg;
      warning.hidden = false;
    }),
  ]);
  taxonomy = t;
  lessons = l;
  builtin = validatePack(pack, t);
  store = db;
  let pending;
  try {
    pending = JSON.parse(sessionStorage.getItem('sat-pending-answer'));
  } catch {}
  if (pending && typeof pending.value === 'string') {
    await store((d) => {
      const s = d.session;
      if (
        s?.id === pending.sessionId &&
        !s.done &&
        s.index === pending.index &&
        !s.submitted[s.index] &&
        (!s.deadline || pending.at < s.deadline)
      )
        s.answers[s.index] = pending.value;
    });
    try {
      sessionStorage.removeItem('sat-pending-answer');
    } catch {}
  }
  window.addEventListener('hashchange', () => {
    render().then(() => main.focus());
  });
  await render();
} catch (e) {
  main.textContent = 'Unable to open the workspace. ' + e.message;
}
