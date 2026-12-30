'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const katex = require('katex');
const bank = require('../lib/bank');
const { tests: modelTests, STANDARDS } = require('../lib/model-tests');
const engine = require('../lib/exam-engine');
const report = require('../lib/report');
const { calculate, outcomeOf, countOutcome } = require('../lib/scoring');
const { seeded } = require('../lib/random');
const { workbook, csv } = require('../lib/xlsx');

test('every formula in the bank renders', () => {
  const broken = [];
  for (const q of bank.questions) for (const t of [q.text, q.passage, q.explanation, q.note, ...q.options]) {
    if (!t) continue;
    const parts = t.split(/(?<!\\)\$/);
    if (parts.length % 2 === 0) { broken.push(`${q.id}: odd $`); continue; }
    parts.forEach((p, i) => { if (i % 2) try { katex.renderToString(p, { throwOnError: true, strict: false }); } catch (e) { broken.push(`${q.id}: ${p}`); } });
  }
  assert.deepEqual(broken, []);
});
test('every question figure exists and its file name does not name the exam', () => {
  for (const q of bank.questions.filter(x => x.image)) {
    assert.match(q.image, /^\/img\/q\/[0-9a-f]{16}\.png$/);
    assert.ok(fs.existsSync(path.join(__dirname, '../public', q.image)), q.id);
  }
});
test('generated questions never carry an exam source or tag', () => {
  for (const q of bank.questions.filter(x => x.origin === 'generated')) { assert.equal(q.sources.length, 0); assert.equal(q.status, 'generated'); assert.ok(q.tags[0].startsWith('Practice')); assert.ok(bank.CATEGORIES.includes(q.standard), q.id); }
  for (const q of bank.questions.filter(x => x.origin === 'original')) assert.ok(q.sources.every(s => /^https:\/\//.test(s.url)), q.id);
});
test('verified means a scan of the original paper is linked', () => {
  for (const q of bank.questions.filter(x => x.status === 'verified')) assert.ok(q.sources.some(s => s.scan), q.id);
});
test('the exam view hides id, answer, explanation, sources and tags', () => {
  const q = bank.questions.find(x => x.passage && !x.image && x.sources.length);
  assert.deepEqual(Object.keys(bank.examView(q)).sort(), ['options', 'passage', 'text']);
});
test('model tests use only checked questions, each once per standard and chapter', () => {
  const seen = new Set();
  for (const t of modelTests) {
    assert.ok(t.questionIds.length <= STANDARDS[t.standard].size + 4, t.id);
    for (const id of t.questionIds) {
      const q = bank.byId.get(id), key = `${t.standard}|${t.chapter}|${id}`;
      assert.equal(q.answerCheck, 'solved'); assert.equal(q.chapter, t.chapter); assert.ok(q.categories.includes(t.standard)); assert.ok(!seen.has(key), key); seen.add(key);
    }
  }
  for (const standard of bank.CATEGORIES) assert.equal([...seen].filter(k => k.startsWith(`${standard}|`)).length, bank.examPool.filter(q => q.categories.includes(standard)).length);
});
test('scoring follows Correct × 1 − Wrong × (1 × penalty%)', () => {
  assert.equal(calculate({ correct: 20, wrong: 8, skipped: 2, penalty: 25 }).mark, 18);
  assert.equal(calculate({ correct: 20, wrong: 8, skipped: 2, penalty: 0 }).mark, 20);
  assert.equal(calculate({ correct: 20, wrong: 8, skipped: 2, penalty: 33 }).mark, 17.36);
  assert.equal(calculate({ correct: 0, wrong: 4, skipped: 0, penalty: 100 }).mark, -4);
  assert.equal(calculate({ correct: 0, wrong: 0, skipped: 5, penalty: 25 }).accuracy, 0);
  assert.equal(outcomeOf(['A', '', 'C', 'E'], ['A', 'B', 'D', 'E']), 'cswc');
  assert.deepEqual(countOutcome('cswc'), { correct: 2, wrong: 1, skipped: 1 });
});
test('mixed exams follow the ratio and stay inside the chosen chapters', () => {
  assert.deepEqual(engine.distribute(50, { board: 40, medical: 20, varsity: 30, engineering: 10 }), { board: 20, medical: 10, varsity: 15, engineering: 5 });
  assert.equal(Object.values(engine.distribute(20, { board: 1, medical: 1, varsity: 1 })).reduce((a, b) => a + b), 20);
  const config = engine.parseConfig({ standard: 'mixed', count: 40, minutes: 40, papers: [1], chapters: ['1-02', '1-05'], mix: { board: 50, medical: 10, varsity: 40, engineering: 0 } });
  const built = engine.compose(config, seeded('x')), ids = built.items.map(x => x.q.id);
  assert.equal(ids.length, 40); assert.equal(new Set(ids).size, 40);
  assert.deepEqual(built.distribution, { board: 20, medical: 4, varsity: 16 });
  assert.ok(built.items.every(x => ['1-02', '1-05'].includes(x.q.chapter) && x.q.answerCheck === 'solved' && x.q.origin === 'original'));
});
test('bad exam settings are rejected', () => {
  for (const bad of [{}, { standard: 'board', count: 0, minutes: 10 }, { standard: 'board', count: 5, minutes: 0 }, { standard: 'board', count: 5, minutes: 5, penalty: 101 }, { standard: 'board', count: 5, minutes: 5, chapters: ['9-99'] }]) assert.throws(() => engine.parseConfig(bad), engine.ConfigError);
});
test('shuffled options keep the right answer, also with five options', () => {
  const rnd = seeded('perm');
  for (const q of bank.examPool) {
    const p = engine.permutation(q, true, rnd); assert.equal([...p].sort().join(''), '01234'.slice(0, q.options.length));
    const view = bank.examView(q, p), letter = engine.correctLetter(q, p);
    assert.equal(view.options[bank.LETTERS.indexOf(letter)], q.options[bank.LETTERS.indexOf(q.answer)]);
    if (q.type === 'statement') assert.equal(p, '01234'.slice(0, q.options.length));
  }
});
test('options that point to other options are never moved', () => {
  for (const o of ['A ও B উভয়ই', 'ক, খ উভয়', 'B ও C', 'None', 'All', 'উভয়ই', 'সবকটি', 'সব গুলো', 'কোনটিই নয়', 'উপরের সবগুলো', 'a ও b কোনটিই নয়']) assert.ok(engine.positional(o), o);
  for (const o of ['সবুজ', 'সবল নিউক্লীয় বল', 'উভয় পাত্রে অণুর সংখ্যা সমান', 'উপরে উঠবে', 'অ্যালুমিনিয়াম', '12 ও 8', 'Alpha']) assert.ok(!engine.positional(o), o);
});
test('search finds full text, part of a word order and keywords', () => {
  const q = bank.questions.find(x => x.text.length > 40 && !x.text.includes('$'));
  assert.ok(bank.search(q.text).some(x => x.id === q.id));
  assert.ok(bank.search('মুক্তিবেগ').length > 5);
  assert.equal(bank.search('zzzz qqqq').length, 0);
  assert.ok(bank.filter({ institution: 'du', year: '2022' }).every(x => x.sources.some(s => s.code === 'du' && s.year === 2022)));
});
test('the report counts add up and no paper of the bank is left out of it', () => {
  const s = report.summary(), papers = new Set(s.papers.map(p => [p.code, p.year, p.paper || '', p.unit || '', p.session || ''].join('|')));
  for (const q of bank.questions) for (const x of q.sources) assert.ok(papers.has([x.code, x.year, x.category === 'board' ? q.paper : '', x.unit || '', x.session || ''].join('|')), `${q.id} ${JSON.stringify(x)}`);
  assert.equal(s.totals.questions, s.totals.verified + s.totals.unverified + s.totals.generated);
  for (const p of s.papers) if (p.expected !== null) assert.equal(p.missing, Math.max(0, p.expected - p.found - p.rejected));
  const ids = report.missingRows().map(m => m.id); assert.equal(new Set(ids).size, ids.length, 'missing ids must be unique');
});
test('the spreadsheet export is a zip package and the CSV guards against formulas', () => {
  const file = workbook(report.exportSheets()); assert.equal(file.subarray(0, 2).toString(), 'PK');
  const out = csv([['a', '=1+1', 'x,"y"']]); assert.ok(out.includes('"x,""y"""')); assert.ok(!/(^|,)=1\+1/.test(out));
});
