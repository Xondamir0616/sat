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
      const req = indexedDB.open('sat-training-lab', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('profile');
      };
      req.onsuccess = () => finish(req.result);
      req.onerror = req.onblocked = () => finish(null);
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
  // Read and update in the same transaction so two tabs cannot overwrite each other’s attempts.
  return function transaction(update) {
    if (!db) {
      const next = structuredClone(memory);
      if (update) update(next);
      memory = next;
      return Promise.resolve(next);
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction('profile', update ? 'readwrite' : 'readonly');
      const store = tx.objectStore('profile'),
        req = store.get('local');
      let state, problem;
      req.onsuccess = () => {
        state = req.result ?? initial();
        try {
          if (update) {
            update(state);
            store.put(state, 'local');
          }
        } catch (e) {
          problem = e;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(state);
      tx.onabort = () => reject(problem || tx.error || Error('Storage write failed.'));
    });
  };
}
