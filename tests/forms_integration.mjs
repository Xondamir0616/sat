import assert from 'node:assert/strict';
import fs from 'node:fs';
import { summaries, hydrate } from '../web/js/core/library.js';
import { buildForms, loadForm } from '../web/js/core/forms.js';
import { startForm, finishModule, continueExam } from '../web/js/core/exam.js';
import { initial, key } from '../web/js/core/model.js';
import { validateBackup } from '../web/js/core/backup.js';

const [url, token] = process.argv.slice(2);
Object.defineProperty(globalThis, 'localStorage', {value: {getItem: () => token, setItem() {}}});
const send = globalThis.fetch;
globalThis.fetch = (path, opts) => send(url + path, {
  ...opts, headers: {...opts.headers, Origin: url},
});
const rows = await summaries();
assert.equal(rows.length,2465);
assert.ok(rows.every(q => q.bulk && !q.stem));
const catalog = buildForms(rows, [], true);
assert.deepEqual(catalog.map(c => c.modules.length),[48,52]);
const d = initial();
const plan = await loadForm(catalog,'complete',23,hydrate);
assert.equal(new Set(plan.flat(2).map(key)).size,98);
d.exam = startForm(plan,'complete',24,'fixture',100);
for (let i=0; i<4; i++) {
  const m = d.exam.modules[i];
  assert.equal(m.questions.length,[27,27,22,22][i]);
  m.questions.forEach((q,j) => m.answers[j] = q.correctOptionId ?? q.acceptedResponses[0]);
  finishModule(d,m.deadline);
  if (i < 3) continueExam(d.exam, m.deadline + (i === 1 ? 600000 : 0));
}
assert.equal(d.attempts.length,98);
assert.ok(d.attempts.every(a => a.isCorrect));
validateBackup({app:'sat-training-lab',version:1,state:d},
  JSON.parse(fs.readFileSync('web/data/taxonomy.json')),[]);
console.log('SQLite: 2,465 inputs, 48 R&W and 52 Math modules, full form 24 graded and restorable.');
