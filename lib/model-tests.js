'use strict';
// Chapterwise model tests, built deterministically from the question bank: every question of a chapter/standard is used exactly once.
const bank = require('./bank');
const { seeded, shuffle } = require('./random');

const STANDARDS = {
  board: { title: 'Board Standard', size: 25, minutes: 25, penalty: 0 },
  medical: { title: 'Medical Admission Standard', size: 50, minutes: 30, penalty: 25 },
  varsity: { title: 'Varsity Admission Standard', size: 25, minutes: 25, penalty: 25 },
  engineering: { title: 'Engineering Admission Standard', size: 25, minutes: 35, penalty: 25 }
};
const MIN_QUESTIONS = 5; // A shorter leftover joins the previous test instead of becoming a tiny test.

function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  if (out.length > 1 && out.at(-1).length < MIN_QUESTIONS) out.at(-2).push(...out.pop());
  return out;
}
// Questions that share a passage stay together and in order.
function orderForTest(questions, seed) {
  const groups = new Map();
  for (const q of questions) { const key = q.passage ? `p:${q.passage}` : q.id; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(q); }
  return shuffle([...groups.values()], seeded(seed)).flat();
}
const tests = [], byId = new Map();
function add(standard, chapter, group, questions) {
  const { size, minutes, penalty, title } = STANDARDS[standard];
  chunk(orderForTest(questions, `${standard}|${chapter.id}|${group?.code || ''}`), size).forEach((part, i) => {
    const id = [standard, chapter.id, group?.code, i + 1].filter(Boolean).join('_');
    const test = { id, standard, chapter: chapter.id, paper: chapter.paper, group: group?.code || '', no: i + 1,
      title: `${chapter.name} — ${group ? group.name : title} Model Test ${i + 1}`, questionIds: part.map(q => q.id), count: part.length,
      full: part.length >= size, minutes: Math.max(5, Math.ceil(minutes * part.length / size)), penalty };
    tests.push(test); byId.set(id, test);
  });
}
for (const chapter of bank.chapters) {
  for (const standard of Object.keys(STANDARDS)) {
    const pool = bank.filter({ chapter: chapter.id, category: standard }, bank.examPool);
    if (standard !== 'varsity') { if (pool.length) add(standard, chapter, null, pool); continue; }
    // Varsity: a separate series per university in priority order; a question asked by several goes to the first of them.
    const groups = new Map();
    for (const q of pool) {
      const code = q.sources.filter(s => s.category === 'varsity').map(s => s.code).sort((a, b) => bank.institutions[a].rank - bank.institutions[b].rank)[0];
      if (!groups.has(code)) groups.set(code, []); groups.get(code).push(q);
    }
    // Universities with too few questions in this chapter are combined, so no question is left out.
    const small = [];
    for (const [code, qs] of [...groups].sort((a, b) => bank.institutions[a[0]].rank - bank.institutions[b[0]].rank)) {
      if (qs.length >= MIN_QUESTIONS || code === 'du') add(standard, chapter, { code, name: bank.institutions[code].short }, qs); else small.push(...qs);
    }
    if (small.length) add(standard, chapter, { code: 'mixed', name: 'অন্যান্য বিশ্ববিদ্যালয়' }, small);
  }
}
module.exports = { STANDARDS, tests, byId };
