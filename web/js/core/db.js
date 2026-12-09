import { initial } from './model.js';
export async function openStore(warn) {
  const db = await new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) {
        value?.close();
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 3000);
    try {
      const req = indexedDB.open('sat-training-lab', 3);
      req.onupgradeneeded = (event) => {
        clearTimeout(timer);
        req.result.createObjectStore('sessionQuestions');
        if (event.oldVersion >= 2) return;
        const profile = req.result.objectStoreNames.contains('profile')
          ? req.transaction.objectStore('profile')
          : req.result.createObjectStore('profile');
        const imports = req.result.createObjectStore('questionVersions');
        const attempts = req.result.createObjectStore('attempts');
        const read = profile.get('local');
        read.onsuccess = () => {
          if (!read.result) return;
          const { imported, attempts: history, ...state } = read.result;
          imported.forEach((q, i) => imports.add(q, i));
          history.forEach((a, i) => attempts.add(a, i));
          profile.put(state, 'local');
        };
      };
      req.onsuccess = () => finish(req.result);
      req.onerror = () => finish(null);
      req.onblocked = () => {
        clearTimeout(timer);
        warn('Close other SAT Training Lab tabs to finish migrating this profile.');
      };
    } catch {
      finish(null);
    }
  });
  let memory = initial();
  if (!db) warn('Temporary storage. Export your progress before closing this tab.');
  if (db)
    db.onversionchange = () => {
      db.close();
      warn('Storage changed in another tab. Reload before continuing.');
    };
  // Immutable rows are cached by a transactionally updated revision, including across tabs.
  const tables = { imported: 'questionVersions', attempts: 'attempts' };
  let cache, sessionCache;
  return function transaction(update) {
    if (!db) {
      const next = structuredClone(memory);
      if (update) update(next);
      memory = next;
      return Promise.resolve(next);
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(
        ['profile', 'sessionQuestions', ...Object.values(tables)],
        update ? 'readwrite' : 'readonly',
      );
      const profile = tx.objectStore('profile'),
        req = profile.get('local');
      let state, problem, nextCache, nextSession;
      req.onsuccess = () => {
        state = req.result ?? initial();
        const rev = state.rowRevision || 0;
        delete state.rowRevision;
        const oldRef = state.sessionRef;
        delete state.sessionRef;
        let originalQuestions = state.session?.questions;
        function apply(rows) {
          try {
            for (const name of Object.keys(tables)) state[name] = rows[name].slice();
            let changed = false;
            if (update) {
              update(state);
              const slim = { ...state };
              for (const [name, table] of Object.entries(tables)) {
                const before = rows[name],
                  after = state[name],
                  store = tx.objectStore(table);
                for (let i = 0; i < after.length; i++)
                  if (after[i] !== before[i]) {
                    store.put(after[i], i);
                    changed = true;
                  }
                if (after.length < before.length) {
                  store.delete(IDBKeyRange.lowerBound(after.length));
                  changed = true;
                }
                delete slim[name];
              }
              if (state.session) {
                let ref = oldRef;
                if (!ref || state.session.questions !== originalQuestions) {
                  ref = crypto.randomUUID();
                  tx.objectStore('sessionQuestions').put(state.session.questions, ref);
                }
                const { questions, ...session } = state.session;
                slim.session = session;
                slim.sessionRef = ref;
                nextSession = { ref, questions };
              }
              if (oldRef && oldRef !== slim.sessionRef)
                tx.objectStore('sessionQuestions').delete(oldRef);
              slim.rowRevision = rev + Number(changed);
              profile.put(slim, 'local');
            }
            nextCache = {
              rev: rev + Number(changed),
              imported: state.imported.slice(),
              attempts: state.attempts.slice(),
            };
          } catch (e) {
            problem = e;
            tx.abort();
          }
        }
        function readRows() {
          if (cache?.rev === rev) {
            apply(cache);
            return;
          }
          const rows = {};
          for (const [name, table] of Object.entries(tables)) {
            const read = tx.objectStore(table).getAll();
            read.onsuccess = () => {
              rows[name] = read.result;
              if (Object.keys(rows).length === 2) apply(rows);
            };
          }
        }
        if (oldRef) {
          function attach(questions) {
            if (!questions) {
              problem = Error('Saved session questions are missing.');
              tx.abort();
              return;
            }
            originalQuestions = questions;
            state.session.questions = questions;
            nextSession = { ref: oldRef, questions };
            readRows();
          }
          if (sessionCache?.ref === oldRef) attach(sessionCache.questions);
          else {
            const read = tx.objectStore('sessionQuestions').get(oldRef);
            read.onsuccess = () => attach(read.result);
          }
        } else readRows();
      };
      tx.oncomplete = () => {
        cache = nextCache;
        sessionCache = nextSession;
        resolve(state);
      };
      tx.onabort = () => reject(problem || tx.error || Error('Storage write failed.'));
    });
  };
}
