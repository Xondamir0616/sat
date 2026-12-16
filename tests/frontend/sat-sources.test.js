import test from 'node:test';
import assert from 'node:assert/strict';
import { satSources } from '../../web/js/views/sat-sources.js';

test('offline resource card lists the same four official links in both languages', () => {
  const prior = globalThis.document;
  globalThis.document = { createElement: (tag) => ({
    tag, attrs: {}, children: [],
    setAttribute(key, value) { this.attrs[key] = value; },
    append(...children) { this.children.push(...children); },
  }) };
  try {
    const walk = (value) => typeof value === 'string'
      ? [value] : [value, ...value.children.flatMap(walk)];
    const expectations = [
      'https://academic.macmillan.com/academictrade/9781457316845/theofficialsatstudyguidesecondedition/',
      'https://satsuite.collegeboard.org/practice/practice-tests/bluebook',
      'https://satsuite.collegeboard.org/practice/practice-tests/paper',
      'https://satsuite.collegeboard.org/practice/student-question-bank',
    ];
    for (const lang of ['en', 'ru']) {
      const tree = walk(satSources(lang));
      const links = tree.filter((value) => value.tag === 'a');
      assert.deepEqual(links.map((link) => link.attrs.href), expectations);
      assert.ok(links.every((link) => link.attrs.rel === 'noopener noreferrer'));
      const copy = tree.filter((value) => typeof value === 'string').join(' ');
      assert.match(copy, /9781457316845/);
      assert.match(copy, lang === 'ru' ? /Ссылки требуют интернета/ : /Links require internet/);
      assert.match(copy, lang === 'ru' ? /не адаптивный/ : /not adaptive/);
    }
  } finally {
    if (prior === undefined) delete globalThis.document;
    else globalThis.document = prior;
  }
});
