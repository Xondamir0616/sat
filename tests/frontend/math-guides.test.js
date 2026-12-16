import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mathGuides, mathGuideFor } from '../../web/js/core/math-guides.js';
const taxonomy = JSON.parse(readFileSync(new URL('../../web/data/taxonomy.json', import.meta.url)));
test('original guides cover all canonical Math skills in both languages', () => {
  const skills = ['Algebra', 'Advanced Math', 'Problem-Solving and Data Analysis', 'Geometry and Trigonometry'].flatMap((domain) => taxonomy[domain]);
  assert.equal(skills.length, 19);
  assert.deepEqual([...mathGuides.keys()].sort(), skills.sort());
  for (const [skill, bilingual] of mathGuides) {
    for (const lang of ['en', 'ru']) {
      const guide = mathGuideFor({ section: 'Math', skill }, lang);
      assert.equal(guide, bilingual[lang]);
      assert.equal(guide.steps.length, 3);
      for (const value of [guide.concept, guide.problem, guide.hint, ...guide.steps, guide.trap, guide.practice, guide.check])
        assert.ok(typeof value === 'string' && value.trim());
      assert.notEqual(guide.problem, guide.practice);
    }
    assert.notEqual(bilingual.en.concept, bilingual.ru.concept);
  }
  assert.equal(mathGuideFor({ section: 'Reading and Writing', skill: 'Circles' }, 'ru'), undefined);
  assert.equal(mathGuideFor({ section: 'Math', skill: 'Unknown' }, 'en'), undefined);
});
