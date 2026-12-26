import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initial, validatePack, key } from '../../web/js/core/model.js';
import { startForm, finishModule, continueExam, sections } from '../../web/js/core/exam.js';
import { buildForms, getForm, loadForm } from '../../web/js/core/forms.js';
import { validateBackup } from '../../web/js/core/backup.js';
const read = name => JSON.parse(fs.readFileSync(new URL('../../web/data/' + name + '.json', import.meta.url)));
const base = read('questions').questions, taxonomy = read('taxonomy');
function fixtures(section, count) {
  const examples = base.filter(q => q.section === sections[section]);
  return Array.from({length: count}, (_,i) => {
    const q = structuredClone(examples[i % examples.length]);
    q.id = 'fixture-' + section + '-' + i;
    q.stem += ' [' + i + ']';
    return q;
  });
}
test('shipped bank has one R&W module, three Math modules and no complete form', () => {
  const pool = buildForms(base, []);
  assert.deepEqual(pool.map(p => [p.modules.length,p.available,p.remainder]), [[1,41,14],[3,68,2]]);
  assert.throws(() => getForm(pool, 'complete', 0), /Not enough/);
  assert.deepEqual(buildForms(base, [], true).map(c => c.available), [0,0]);
  for (const i of [0,1]) {
    const form = startForm(getForm(pool,i,0), i, 1, 'check', 0);
    assert.equal(form.modules[0].deadline, [32,35][i] * 60000);
    assert.equal(form.modules[0].questions.length, [27,22][i]);
    assert.equal(form.section, i);
  }
});
test('large packs generate repeatable disjoint forms across reordered imports', () => {
  const rw = fixtures(0, 1300), math = fixtures(1, 1165);
  const imported = [...rw,...math];
  for (let i=0; i<imported.length; i+=500) validatePack({schemaVersion:1,questions:imported.slice(i,i+500)},taxonomy,base);
  assert.throws(() => validatePack({schemaVersion:1,questions:rw.slice(0,10)}, taxonomy, imported), /duplicate/);
  const pools = buildForms([...base, ...imported], imported, true);
  const reversed = buildForms([...base,...imported.toReversed()],imported,true);
  assert.deepEqual(pools.map(c => c.modules.length),[48,52]);
  for (let i=0; i<2; ++i) {
    const ids = pools[i].modules.flat().map(key);
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(ids,reversed[i].modules.flat().map(key));
    for (const m of pools[i].modules) {
      assert.equal(m.length,[27,22][i]);
      assert.equal(new Set(m.map(q => q.domain)).size,4);
      assert.ok(m.every(q => q.id.startsWith('fixture-') && q.section === sections[i]));
    }
  }
  assert.equal(new Set(Array.from({length:24},(_,i) => getForm(pools,'complete',i)).flat(3).map(key)).size,24*98);
  assert.throws(() => getForm(pools,'complete',24));
});
test('one question version, no duplicate copies or reserved adaptive items', () => {
  const qs = fixtures(0,27);
  const extra = [{...qs[0],version:2}, {...qs[1],id:'duplicate'}, {...qs[2],id:'other',stem:'reserved',tags:['exam-first']}];
  const pool = buildForms([...qs,...extra],[]);
  assert.equal(pool[0].available,27);
  assert.equal(pool[0].modules[0].find(q => q.id === qs[0].id).version,2);
});
test('fixed exam locks answers, honors the break, restores and grades once', () => {
  const d = initial();
  d.imported = [...fixtures(0,54), ...fixtures(1,44)];
  const plans = getForm(buildForms([...base,...d.imported],d.imported,true),'complete',0);
  d.exam = startForm(plans,'complete',1,'practice',0);
  let now = 0;
  for (let i=0;i<4;i++) {
    const m = d.exam.modules[i];
    assert.equal(m.deadline-now, [32,32,35,35][i]*60000);
    assert.deepEqual(m.questions.map(key),plans.flat()[i].map(key));
    m.questions.forEach((q,j) => m.answers[j] = q.correctOptionId || q.acceptedResponses[0]);
    finishModule(d, ++now);
    if (i===1) {
      continueExam(d.exam,now+599999);
      assert.equal(d.exam.phase,'break');
      now+=600000;
    }
    const restored = validateBackup(structuredClone({app:'sat-training-lab',version:1,state:d}),taxonomy,base);
    d.exam = restored.exam;
    if (i<3) continueExam(d.exam, now);
  }
  finishModule(d,now);
  assert.equal(d.exam.phase,'results');
  assert.equal(d.attempts.length,98);
  assert.ok(d.attempts.every(a => a.isCorrect));
});

test('catalog entries must hydrate to the exact requested question versions', async () => {
  const full = fixtures(0,27);
  const rows = full.map(({id,version,domain,difficulty,section}) =>
    ({id,version,domain,difficulty,section,bulk:true}));
  const catalog = buildForms([...base,...rows],[],true);
  assert.equal(catalog[0].modules.length,1);
  assert.equal(catalog[1].modules.length,0);
  await assert.rejects(loadForm(catalog,0,0,async () => []), /unavailable/);
  await assert.rejects(loadForm(catalog,0,0,async qs =>
    qs.map(q => ({...q,stem:'wrong version',version:2}))), /unavailable/);
});
