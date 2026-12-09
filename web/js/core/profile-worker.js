import { validateBackup } from './backup.js';
self.onmessage = async ({ data }) => {
  try {
    if (data.file) {
      const backup = JSON.parse(await data.file.text());
      validateBackup(backup, data.taxonomy, data.base);
      self.postMessage({ value: backup });
    } else {
      const blob = new Blob(
        [JSON.stringify({ app: 'sat-training-lab', version: 1, state: data.state })],
        { type: 'application/json' },
      );
      self.postMessage({ value: blob });
    }
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
