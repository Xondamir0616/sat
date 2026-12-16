import { hydrate, summaries } from './core/library.js';
import { openStore } from './core/db.js';
import { currentBank, validatePack, makeSession, record } from './core/model.js';
import { finishModule, reserved } from './core/exam.js';
import { navIcon } from './core/nav-icons.js';
import { el, box } from './core/ui.js';
const main = document.querySelector('main'),
  warning = document.querySelector('#warning');
const pages = {
  dashboard: 'Overview',
  trainer: 'Skill trainer',
  bank: 'Question bank',
  diagnostic: 'Diagnostic',
  session: 'Practice session',
  errors: 'Error Lab',
  analytics: 'Analytics',
  planner: 'Study planner',
  exam: 'Exam simulator',
  settings: 'Settings',
  imports: 'Import Center',
};
const groups = [
  ['Workspace', ['dashboard', 'planner', 'analytics']],
  ['Training', ['trainer', 'bank', 'diagnostic', 'session', 'errors', 'exam']],
  ['Manage', ['imports', 'settings']],
];
const nav = document.querySelector('nav');
for (const [name, ids] of groups) {
  nav.append(el('div', { class: 'navgroup' }, name));
  for (const id of ids)
    nav.append(
      el(
        'a',
        { href: '#/' + id, title: pages[id], 'aria-label': pages[id] },
        navIcon(id),
        el('span', {}, pages[id]),
      ),
    );
}
let catalogCache;
async function libraryBank() {
  return (catalogCache ??= summaries().catch((e) => {
    catalogCache = null;
    warning.hidden = false;
    warning.textContent = 'Local library unavailable. ' + e.message;
    return [];
  }));
}
function invalidateLibrary() {
  catalogCache = null;
}
window.addEventListener('storage', (e) => {
  if (e.key === 'sat-library-change') {
    invalidateLibrary();
    render();
  }
});
function libraryChanged() {
  invalidateLibrary();
  localStorage.setItem('sat-library-change', crypto.randomUUID());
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
async function start(qs, mode, smartPrefs, practiceSource) {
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
  qs = await hydrate(qs);
  await save((s) => {
    if (s.session?.id !== previous)
      throw Error('Session changed in another tab. Refresh and try again.');
    if (mode === 'smart') s.settings.smart = smartPrefs;
    s.session = makeSession(qs, mode, crypto.randomUUID(), Date.now());
    if (practiceSource) s.session.practiceSource = practiceSource;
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
  if (state.exam?.phase === 'running' && Date.now() >= state.exam.modules.at(-1).deadline) {
    state = await store((d) => {
      if (d.exam?.phase === 'running' && Date.now() >= d.exam.modules.at(-1).deadline)
        finishModule(d, Date.now());
    });
  }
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
    route === 'imports'
      ? './views/imports.js'
      : route === 'exam'
        ? './views/exam.js'
        : route === 'session'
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
  const needsBank = route !== 'session' && route !== 'imports' && !(route === 'exam' && state.exam);
  const all = needsBank ? [...builtin, ...(await libraryBank()), ...state.imported] : [],
    bank = needsBank ? currentBank(all).filter((q) => !reserved(q)) : [];
  if (ticket !== renderId) return;
  const view = module.view({
    route,
    params: new URLSearchParams(search),
    state,
    bank,
    all,
    taxonomy,
    builtin,
    libraryChanged,
    loadPracticeBank: async () => {
      const library = await libraryBank();
      const latest = await store();
      return { bank: currentBank([...builtin, ...library, ...latest.imported]), attempts: latest.attempts };
    },
    lessons,
    save,
    start,
    go,
    toast,
    render,
    signal,
  });
  document.body.toggleAttribute('data-exam', route === 'exam' && state.exam?.phase === 'running');
  for (const [id, active] of [
    ['studyMode', route !== 'exam'],
    ['examMode', route === 'exam'],
  ])
    document.getElementById(id).setAttribute('aria-pressed', String(active));
  main.dataset.route = route;
  const position =
    route === 'session' && state.session
      ? [state.session.id, state.session.index, state.session.done].join('/')
      : '';
  if (position && main.dataset.position && main.dataset.position !== position) window.scrollTo(0, 0);
  main.dataset.position = position;
  main.replaceChildren(view);
  const target = document.querySelector('#target');
  const date = new Date(state.settings.target + 'T12:00:00');
  const remaining = Math.round((date - new Date().setHours(12, 0, 0, 0)) / 86400000);
  const dateText = date.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });
  target.title = 'Test date · ' + dateText;
  target.setAttribute('aria-label', target.title);
  target.replaceChildren(
    navIcon('flag'),
    box(
      '',
      el(
        'strong',
        {},
        remaining > 0 ? remaining + ' days to SAT' : remaining === 0 ? 'Test day' : 'Set a new date',
      ),
      el('small', {}, dateText),
    ),
  );
  document.querySelector('#crumb').textContent = pages[route];
  nav.querySelectorAll('a').forEach((a) => {
    if (a.hash === '#/' + route) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  closeMenu();
  if (route !== 'session' || !state.session || state.session.done)
    document.body.removeAttribute('data-focus');
  document.title = pages[route] + ' · SAT Training Lab';
}
const dialog = document.querySelector('#palette'),
  query = document.querySelector('#query');
function matches() {
  document.querySelector('#matches').replaceChildren(
    ...Object.entries(pages)
      .filter(([, v]) => v.toLowerCase().includes(query.value.toLowerCase()))
      .map(([id, v]) => el('a', { href: '#/' + id, onclick: () => dialog.close() }, v)),
  );
}
function palette() {
  if (document.body.hasAttribute('data-exam')) return;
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
const mobile = matchMedia('(max-width: 800px)');
const menu = document.querySelector('#menu');
menu.append(navIcon('panel'));
function closeMenu() {
  document.body.classList.remove('open');
  menu.setAttribute(
    'aria-expanded',
    String(!mobile.matches && !document.body.classList.contains('compact')),
  );
}
mobile.addEventListener('change', closeMenu);
menu.onclick = () => {
  document.body.classList.toggle(mobile.matches ? 'open' : 'compact');
  menu.setAttribute(
    'aria-expanded',
    String(
      mobile.matches
        ? document.body.classList.contains('open')
        : !document.body.classList.contains('compact'),
    ),
  );
};
document.addEventListener('click', (e) => {
  if (mobile.matches && !e.target.closest('aside, #menu')) closeMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.body.classList.contains('open')) {
    closeMenu();
    menu.focus();
  }
});
document.querySelector('#search').prepend(navIcon('search'));
document.querySelector('#studyMode').prepend(navIcon('book'));
document.querySelector('#examMode').prepend(navIcon('exam'));
const appearance = document.querySelector('#appearance');
appearance.append(navIcon('moon'), navIcon('sun'));
appearance.onclick = () => {
  window.__satTheme.set(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  const control = main.querySelector('[aria-label="Color palette"]');
  if (control) {
    control.value = window.__satTheme.get();
    control.dispatchEvent(new Event('change'));
  }
};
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
  let examAnswer;
  try {
    examAnswer = JSON.parse(sessionStorage.getItem('sat-exam-answer'));
  } catch {}
  if (typeof examAnswer?.value === 'string') {
    await store((d) => {
      const m = d.exam?.modules.at(-1);
      if (
        d.exam?.phase === 'running' &&
        m.id === examAnswer.moduleId &&
        m.index === examAnswer.index &&
        examAnswer.at < m.deadline
      )
        m.answers[m.index] = examAnswer.value;
    });
    try {
      sessionStorage.removeItem('sat-exam-answer');
    } catch {}
  }
  window.addEventListener('hashchange', () => {
    render().then(() => {
      main.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  });
  await render();
} catch (e) {
  main.textContent = 'Unable to open the workspace. ' + e.message;
}
