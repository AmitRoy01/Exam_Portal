'use strict';
// Question collection report. data/collection.json lists every exam paper that was looked for;
// what was found is counted from the question bank itself, so the report can never disagree with it.
const bank = require('./bank');
const papers = require('../data/collection.json');
// Real exam questions that cannot be used (misprint, no correct option, figure lost). They are listed, never hidden.
const rejected = require('../data/rejected.json');

// A board paper is code + year + paper; an admission exam is code + year + unit + session.
const paperKey = (code, year, paper, unit, session) => [code, year, paper || '', unit || '', session || ''].join('|');
const keysOf = (q, paper) => new Set((q.sources || []).map(s => s.category === 'board' ? paperKey(s.code, s.year, paper) : paperKey(s.code, s.year, '', s.unit, s.session)));
const found = new Map(), verified = new Map(), bad = new Map();
for (const q of bank.questions) {
  for (const key of keysOf(q, q.paper)) { found.set(key, (found.get(key) || 0) + 1); if (q.status === 'verified') verified.set(key, (verified.get(key) || 0) + 1); }
}
for (const r of rejected) for (const key of keysOf(r, r.paper)) bad.set(key, (bad.get(key) || 0) + 1);
const rows = papers.map(p => {
  const key = paperKey(p.code, p.year, p.paper, p.unit, p.session), got = found.get(key) || 0, unusable = bad.get(key) || 0;
  // expected === null: the number of physics questions in that paper is not known, so no number is invented.
  return { ...p, name: bank.institutions[p.code].name, found: got, verified: verified.get(key) || 0, rejected: unusable, missing: p.expected === null ? null : Math.max(0, p.expected - got - unusable) };
});
const missing = rows.flatMap(p => {
  const base = { paper: p.paper || null, chapter: '', category: p.category, code: p.code, name: p.name, unit: p.unit || '', session: p.session || '', year: p.year, url: p.url || '', attempts: p.attempts };
  const id = n => ['MISS', p.code.toUpperCase(), p.session || p.year, p.paper ? `P${p.paper}` : '', (p.unit || '').replace(/ Unit$/, '').replace(/\W+/g, ''), n].filter(Boolean).join('-');
  if (p.expected === null) return p.found ? [] : [{ ...base, id: id('ALL'), info: 'সম্পূর্ণ পরীক্ষার পদার্থবিজ্ঞান অংশ (প্রশ্নসংখ্যা অজানা)', status: 'Missing', remarks: p.remarks }];
  return Array.from({ length: p.missing }, (_, i) => ({ ...base, id: id(String(i + 1).padStart(2, '0')), info: `${p.expected}টির মধ্যে ${p.found}টি পাওয়া গেছে${p.rejected ? `, ${p.rejected}টি ত্রুটিপূর্ণ বলে বাদ` : ''}; বাকিগুলোর একটি`, status: 'Missing', remarks: p.remarks }));
});
const add = (map, key, p) => { const g = map.get(key) || { key, papers: 0, expected: 0, found: 0, verified: 0, rejected: 0, missing: 0, unknown: 0 }; g.papers++; g.found += p.found; g.rejected += p.rejected; g.verified += p.verified; if (p.expected === null) g.unknown++; else { g.expected += p.expected; g.missing += p.missing; } map.set(key, g); };
function summary() {
  const byInstitution = new Map(), byYear = new Map();
  for (const p of rows) { add(byInstitution, p.code, p); add(byYear, p.year, p); }
  const count = status => bank.questions.filter(q => q.status === status).length;
  return {
    totals: { questions: bank.questions.length, original: bank.questions.filter(q => q.origin === 'original').length, verified: count('verified'), unverified: count('unverified'), generated: count('generated'),
      answerChecked: bank.examPool.length, rejected: rejected.length, missing: missing.length, sourceTags: bank.questions.reduce((n, q) => n + (q.sources || []).length, 0) },
    institutions: [...byInstitution.values()].map(g => ({ ...g, name: bank.institutions[g.key].name, category: bank.institutions[g.key].category, rank: bank.institutions[g.key].rank })).sort((a, b) => a.rank - b.rank),
    years: [...byYear.values()].sort((a, b) => b.key - a.key),
    chapters: bank.chapters.map(c => { const qs = bank.filter({ chapter: c.id }); return { id: c.id, name: c.name, paper: c.paper, questions: qs.length, verified: qs.filter(q => q.status === 'verified').length, generated: qs.filter(q => q.origin === 'generated').length, ...Object.fromEntries(bank.CATEGORIES.map(k => [k, qs.filter(q => q.categories.includes(k)).length])) }; }),
    papers: rows.map(({ attempts, ...p }) => p)
  };
}
function missingRows({ category, code, year, paper } = {}) {
  return missing.filter(m => (!category || m.category === category) && (!code || m.code === code) && (!year || String(m.year) === String(year)) && (!paper || String(m.paper) === String(paper)));
}
function rejectedRows({ category, code, year, paper } = {}) {
  return rejected.filter(r => (!paper || String(r.paper) === String(paper)) && r.sources.some(s => (!category || s.category === category) && (!code || s.code === code) && (!year || String(s.year) === String(year))))
    .map(r => ({ id: r.id, paper: r.paper, chapter: r.chapter ? bank.chapterById.get(r.chapter).name : '', number: r.number, text: r.text, options: r.options, reason: r.reason, url: r.url, exams: r.sources.map(s => `${bank.institutions[s.code].short}${s.unit ? ` ${s.unit}` : ''} ${s.year}`) }));
}
const sourceType = q => q.origin === 'generated' ? 'Written for this app' : q.sources.some(s => s.scan) ? 'Scan of the original paper' : q.sources.every(s => s.reprint) ? 'Coaching-centre reprint' : 'Question-bank website';
function exportSheets() {
  const s = summary();
  return [
    { name: 'Summary', rows: [['Item', 'Count'], ['Total questions in the bank', s.totals.questions], ['Original questions', s.totals.original], ['Verified', s.totals.verified], ['Unverified', s.totals.unverified], ['Generated (practice)', s.totals.generated], ['Answer independently solved', s.totals.answerChecked], ['Original questions left out (faulty)', s.totals.rejected], ['Missing question slots', s.totals.missing], ['Exam source tags', s.totals.sourceTags]] },
    { name: 'Missing', rows: [['Question ID', 'Paper', 'Chapter', 'Category', 'Board / University', 'Unit', 'Session', 'Examination Year', 'Expected Question Information', 'Source Search Attempts', 'Source URL', 'Status', 'Remarks'], ...missing.map(m => [m.id, m.paper ? `Physics ${m.paper === 1 ? '1st' : '2nd'}` : 'Admission', m.chapter || 'অজানা', m.category, m.name, m.unit, m.session, m.year, m.info, m.attempts, m.url, m.status, m.remarks])] },
    { name: 'Exam papers', rows: [['Category', 'Board / University', 'Unit', 'Session', 'Year', 'Paper', 'Expected', 'Found', 'Verified', 'Left out (faulty)', 'Missing', 'Source URL', 'Remarks'], ...s.papers.map(p => [p.category, p.name, p.unit || '', p.session || '', p.year, p.paper || 'Admission', p.expected ?? 'অজানা', p.found, p.verified, p.rejected, p.missing ?? 'অজানা', p.url || '', p.remarks])] },
    { name: 'Left out (faulty)', rows: [['Question ID', 'Paper', 'Chapter', 'Exam', 'Question', 'Reason', 'Source URL'], ...rejectedRows().map(r => [r.id, r.paper || '', r.chapter, r.exams.join(' | '), r.text, r.reason, r.url || ''])] },
    { name: 'Chapters', rows: [['Chapter', 'Name', 'Paper', 'Questions', 'Verified', 'Generated', 'Board', 'Medical', 'Varsity', 'Engineering'], ...s.chapters.map(c => [c.id, c.name, c.paper, c.questions, c.verified, c.generated, c.board, c.medical, c.varsity, c.engineering])] },
    { name: 'Question sources', rows: [['Question ID', 'Paper', 'Chapter', 'Question', 'Status', 'Answer check', 'Sources', 'Source type', 'Source URL'], ...bank.questions.map(q => [q.id, q.paper, bank.chapterById.get(q.chapter).name, q.text, q.status, q.answerCheck || '', q.tags.join(' | '), sourceType(q), q.sources?.[0]?.url || ''])] }
  ];
}
module.exports = { summary, missingRows, rejectedRows, exportSheets };
