'use strict';
// The question bank ships with the app (data/). It is read-only at runtime; nothing about questions is stored in MongoDB.
const syllabus = require('../data/syllabus.json');
const rawQuestions = require('../data/questions');
const sourcesInfo = require('../data/institutions.json');

const LETTERS = ['A', 'B', 'C', 'D', 'E']; // Some university papers have five options.
const CATEGORIES = ['board', 'medical', 'varsity', 'engineering'];
const DIFFICULTIES = ['easy', 'medium', 'hard'];
const TYPES = ['theory', 'numeric', 'statement', 'passage'];
const STATUSES = ['verified', 'unverified', 'generated'];
const chapters = syllabus.papers.flatMap(p => p.chapters.map(c => ({ ...c, paper: p.paper })));
const chapterById = new Map(chapters.map(c => [c.id, c]));

// Search ignores case, LaTeX commands, punctuation, Bangla/English digit differences and য়/ড়/ঢ় encoding differences.
function normalize(text) {
  return String(text || '').normalize('NFC')
    .replace(/[০-৯]/g, d => String(d.charCodeAt(0) - 0x09E6))
    .replace(/\\(?:text|vec|hat|overline|sqrt|frac|dot|overset|underset)\b/g, ' ').replace(/\\[a-zA-Z]+/g, m => ` ${m.slice(1)} `)
    .replace(/[\u200b-\u200d]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}.]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

function problemWith(q) {
  const text = v => typeof v === 'string' && v.trim() !== '';
  if (!text(q.id) || !text(q.text)) return 'id and text are required';
  if (!Array.isArray(q.options) || ![4, 5].includes(q.options.length) || !q.options.every(text)) return '4 or 5 options are required';
  if (new Set(q.options.map(o => o.trim())).size !== q.options.length) return 'options must be different';
  if (!LETTERS.slice(0, q.options.length).includes(q.answer)) return 'answer must be the letter of an option';
  if (!['solved', 'source'].includes(q.answerCheck)) return 'answerCheck must be solved or source';
  if (q.answerCheck === 'solved' && !text(q.explanation)) return 'a solved question needs an explanation';
  if (!chapterById.has(q.chapter)) return `unknown chapter ${q.chapter}`;
  if (!DIFFICULTIES.includes(q.difficulty) || !TYPES.includes(q.type) || !STATUSES.includes(q.status)) return 'bad difficulty, type or status';
  if ((q.origin === 'generated') !== (q.status === 'generated')) return 'generated questions need status "generated"';
  if (q.origin === 'generated' && (q.sources || []).length) return 'a generated question may not claim an exam source';
  if (q.origin === 'original' && !(q.sources || []).length) return 'an original question needs a source';
  for (const s of q.sources || []) {
    if (!CATEGORIES.includes(s.category) || !sourcesInfo[s.code]) return `bad source ${JSON.stringify(s)}`;
    if (!Number.isInteger(s.year) || s.year < 2015 || s.year > 2026) return `source year out of range ${s.year}`;
  }
  return '';
}

const questions = [], byId = new Map();
for (const q of rawQuestions) {
  const problem = problemWith(q) || (byId.has(q.id) ? 'duplicate id' : '');
  if (problem) throw new Error(`Question ${q.id}: ${problem}`);
  q.paper = chapterById.get(q.chapter).paper;
  q.categories = [...new Set((q.sources || []).map(s => s.category))];
  q.tags = tagsOf(q);
  Object.defineProperty(q, 'searchText', { value: normalize([q.text, q.passage, ...q.options, q.topic, chapterById.get(q.chapter).name, chapterById.get(q.chapter).nameEn, ...q.tags].join(' ')) });
  questions.push(q); byId.set(q.id, q);
}

// Exams use only questions whose answer was solved independently. The rest can be read in Study mode, marked as unchecked.
const examPool = questions.filter(q => q.answerCheck === 'solved');

function tagsOf(q) {
  const chapter = chapterById.get(q.chapter);
  const tags = (q.sources || []).map(s => s.category === 'board' ? `${sourcesInfo[s.code].name} | HSC ${s.year}` : `${sourcesInfo[s.code].short}${s.unit ? ` ${s.unit}` : ''}-${s.year}`);
  if (q.origin === 'generated') tags.push('Practice (নিজস্ব তৈরি)');
  return [...new Set(tags), `Chapter ${String(chapter.no).padStart(2, '0')}`, chapter.paper === 1 ? 'Physics 1st' : 'Physics 2nd'];
}

// During an exam: only what is needed to answer. No id, answer, explanation, source or tag.
function examView(q, perm = q.options.map((_, i) => i).join('')) {
  return { text: q.text, options: [...perm].map(i => q.options[i]), ...(q.passage && { passage: q.passage }), ...(q.image && { image: q.image }) };
}
function studyView(q) {
  const { id, text, options, answer, explanation, paper, chapter, topic, difficulty, type, origin, status, answerCheck, note, sources, similar, url, tags, passage, image, categories } = q;
  return { id, text, options, answer, explanation, paper, chapter, chapterName: chapterById.get(chapter).name, topic, difficulty, type, origin, status, answerCheck, note,
    sources: (sources || []).map(s => ({ ...s, name: sourcesInfo[s.code].name })), similar: (similar || []).map(s => `${sourcesInfo[s.code].short} ${s.year}`), url, tags, categories, ...(passage && { passage }), ...(image && { image }) };
}

const answerChecks = ['solved', 'source'];
const list = v => v === undefined || v === '' ? null : (Array.isArray(v) ? v : String(v).split(',')).map(x => String(x).trim()).filter(Boolean);
function filter(params = {}, pool = questions) {
  const papers = list(params.paper), chaps = list(params.chapter), cats = list(params.category), codes = list(params.institution), years = list(params.year);
  const diffs = list(params.difficulty), types = list(params.type), statuses = list(params.status), checks = (list(params.check) || []).filter(c => answerChecks.includes(c)), origin = list(params.origin), topic = params.topic || '';
  const sourceFilter = cats || codes || years;
  return pool.filter(q => (!papers || papers.includes(String(q.paper))) && (!chaps || chaps.includes(q.chapter)) &&
    (!diffs || diffs.includes(q.difficulty)) && (!types || types.includes(q.type)) && (!statuses || statuses.includes(q.status)) &&
    (!checks.length || checks.includes(q.answerCheck)) && (!origin || origin.includes(q.origin)) && (!topic || q.topic === topic) &&
    // One single source must satisfy category, institution and year together ("DU" + "2022" means DU 2022).
    (!sourceFilter || (q.sources || []).some(s => (!cats || cats.includes(s.category)) && (!codes || codes.includes(s.code)) && (!years || years.includes(String(s.year))))));
}
function search(text, pool = questions) {
  const needle = normalize(text);
  if (!needle) return pool;
  const words = needle.split(' ');
  const scored = [];
  for (const q of pool) {
    const phrase = q.searchText.indexOf(needle);
    if (phrase >= 0) { scored.push([phrase === 0 ? 3 : 2, q]); continue; }
    if (words.length > 1 && words.every(w => q.searchText.includes(w))) scored.push([1, q]);
  }
  return scored.sort((a, b) => b[0] - a[0]).map(x => x[1]);
}
function facets() {
  const count = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  const chapterCounts = new Map(), inst = new Map(), years = new Map();
  for (const q of questions) {
    count(chapterCounts, q.chapter);
    for (const key of new Set((q.sources || []).map(s => `${s.category}|${s.code}`))) count(inst, key);
    for (const y of new Set((q.sources || []).map(s => s.year))) count(years, y);
  }
  return {
    total: questions.length, solved: examPool.length, verified: questions.filter(q => q.status === 'verified').length,
    papers: syllabus.papers.map(p => ({ ...p, chapters: p.chapters.map(c => ({ ...c, count: chapterCounts.get(c.id) || 0 })) })),
    institutions: [...inst].map(([key, n]) => { const [category, code] = key.split('|'); return { category, code, name: sourcesInfo[code].name, short: sourcesInfo[code].short, rank: sourcesInfo[code].rank, count: n }; }).sort((a, b) => a.rank - b.rank),
    years: [...years].map(([year, n]) => ({ year, count: n })).sort((a, b) => b.year - a.year)
  };
}
module.exports = { LETTERS, CATEGORIES, DIFFICULTIES, TYPES, STATUSES, syllabus, chapters, chapterById, institutions: sourcesInfo, questions, examPool, byId, normalize, problemWith, examView, studyView, filter, search, facets };
